// Runs a web extension in WebKit's extension engine, the one Safari uses, without touching the Safari on this computer.
//
// It reads one JSON command per line from standard input and writes one JSON answer per line. `e2e/safari.mjs` drives it.

import AppKit
import Network
import WebKit

typealias Fields = [String: Any]

struct HostError: Error, CustomStringConvertible {
    let description: String
}

final class Tab: NSObject, WKWebExtensionTab {
    let id: Int
    let webView: WKWebView
    unowned let window: Window
    private var observers: [NSKeyValueObservation] = []

    init(id: Int, window: Window, configuration: WKWebViewConfiguration, controller: WKWebExtensionController) {
        self.id = id
        self.window = window
        configuration.preferences.inactiveSchedulingPolicy = .none
        webView = WKWebView(frame: window.window.contentView!.bounds, configuration: configuration)
        super.init()

        observers = [
            webView.observe(\.url) { [unowned self] _, _ in controller.didChangeTabProperties(.URL, for: self) },
            webView.observe(\.isLoading) { [unowned self] _, _ in controller.didChangeTabProperties(.loading, for: self) },
        ]
    }

    func window(for context: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { window }

    func indexInWindow(for context: WKWebExtensionContext) -> Int { window.tabs.firstIndex(of: self) ?? NSNotFound }

    func webView(for context: WKWebExtensionContext) -> WKWebView? { webView }

    func url(for context: WKWebExtensionContext) -> URL? { webView.url }

    func isLoadingComplete(for context: WKWebExtensionContext) -> Bool { !webView.isLoading }

    func isSelected(for context: WKWebExtensionContext) -> Bool { window.activeTab === self }

    func close(for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
        window.browser.close(self)
        completionHandler(nil)
    }
}

final class Window: NSObject, WKWebExtensionWindow {
    let id: Int
    let type: WKWebExtension.WindowType
    let window: NSWindow
    unowned let browser: Browser
    var tabs: [Tab] = []
    var activeTab: Tab?

    init(id: Int, type: WKWebExtension.WindowType, frame: CGRect, browser: Browser) {
        self.id = id
        self.type = type
        self.browser = browser
        window = NSWindow(contentRect: frame, styleMask: [.titled, .resizable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        // WebKit draws no animation frames for a window that isn't on screen, and the tools wait for one when they save a
        // page. So the window is there, but nobody sees it or clicks it.
        window.alphaValue = 0
        window.ignoresMouseEvents = true
        window.orderBack(nil)
    }

    func tabs(for context: WKWebExtensionContext) -> [any WKWebExtensionTab] { tabs }

    func activeTab(for context: WKWebExtensionContext) -> (any WKWebExtensionTab)? { activeTab }

    func windowType(for context: WKWebExtensionContext) -> WKWebExtension.WindowType { type }

    func frame(for context: WKWebExtensionContext) -> CGRect { window.frame }

    func screenFrame(for context: WKWebExtensionContext) -> CGRect { NSScreen.main?.frame ?? .zero }

    func focus(for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
        browser.focus(self)
        completionHandler(nil)
    }

    func close(for context: WKWebExtensionContext, completionHandler: @escaping ((any Error)?) -> Void) {
        tabs.forEach(browser.close)
        completionHandler(nil)
    }
}

final class Browser: NSObject, WKWebExtensionControllerDelegate {
    private static let defaultFrame = CGRect(x: 0, y: 0, width: 1000, height: 800)

    private let controller = WKWebExtensionController(configuration: .nonPersistent())
    private var context: WKWebExtensionContext!
    private var windows: [Window] = []
    private var focusedWindow: Window?
    private var nextId = 1

    override init() {
        super.init()
        controller.delegate = self
    }

    // MARK: Commands

    func run(_ command: Fields) async throws -> Any? {
        switch command["command"] as? String {
        case "load":
            try await load(path: command["path"] as! String)
            return nil
        case "useProxy":
            let port = NWEndpoint.Port(rawValue: UInt16(command["port"] as! Int))!
            var proxy = ProxyConfiguration(httpCONNECTProxy: .hostPort(host: "127.0.0.1", port: port))
            proxy.excludedDomains = ["localhost", "127.0.0.1"]
            controller.configuration.defaultWebsiteDataStore.proxyConfigurations = [proxy]
            return nil
        case "open":
            let window = windows.first ?? openWindow(type: .normal, frame: Self.defaultFrame)
            let tab = openTab(url: URL(string: command["url"] as! String)!, in: window)
            return tab.id
        case "clickExtensionButton":
            let tab = try tab(command)
            focus(tab.window)
            context.performAction(for: tab)
            return nil
        case "activate":
            activate(try tab(command))
            return nil
        case "reload":
            try tab(command).webView.reload()
            return nil
        case "navigate":
            try tab(command).webView.load(URLRequest(url: URL(string: command["url"] as! String)!))
            return nil
        case "goBack":
            try tab(command).webView.goBack()
            return nil
        case "close":
            close(try tab(command))
            return nil
        case "tabs":
            return windows.flatMap { window in
                window.tabs.map { tab in
                    [
                        "id": tab.id,
                        "window": window.id,
                        "popup": window.type == .popup,
                        "focused": window === focusedWindow,
                        "url": tab.webView.url?.absoluteString ?? "",
                    ] as Fields
                }
            }
        case "evaluate":
            return try await tab(command).webView.callAsyncJavaScript(
                command["script"] as! String,
                arguments: command["args"] as? Fields ?? [:],
                contentWorld: .page
            )
        case "setLook":
            let window = try tab(command).window.window
            window.appearance = NSAppearance(named: command["dark"] as! Bool ? .darkAqua : .aqua)
            window.setContentSize(NSSize(width: command["width"] as! Int, height: 800))
            return nil
        case "screenshot":
            let image = try await tab(command).webView.takeSnapshot(configuration: nil)
            let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
            try bitmap.representation(using: .png, properties: [:])!
                .write(to: URL(fileURLWithPath: command["path"] as! String))
            return nil
        case "errors":
            return context.errors.map(\.localizedDescription)
        default:
            throw HostError(description: "Unknown command")
        }
    }

    private func load(path: String) async throws {
        let webExtension = try await WKWebExtension(resourceBaseURL: URL(fileURLWithPath: path, isDirectory: true))
        context = WKWebExtensionContext(for: webExtension)
        // Safari grants these when the person turns the extension on, and asks for the websites separately.
        for permission in webExtension.requestedPermissions {
            context.setPermissionStatus(.grantedExplicitly, for: permission)
        }

        try controller.load(context)
        try await context.loadBackgroundContent()
    }

    private func grantWebsites(_ patterns: Set<WKWebExtension.MatchPattern>) {
        for pattern in patterns {
            context.setPermissionStatus(.grantedExplicitly, for: pattern)
        }
    }

    private func tab(_ command: Fields) throws -> Tab {
        guard let tab = windows.flatMap(\.tabs).first(where: { $0.id == command["tab"] as? Int }) else {
            throw HostError(description: "No such tab")
        }
        return tab
    }

    // MARK: Windows and tabs

    private func takeId() -> Int {
        defer { nextId += 1 }
        return nextId
    }

    private func openWindow(type: WKWebExtension.WindowType, frame: CGRect) -> Window {
        let window = Window(id: takeId(), type: type, frame: frame, browser: self)
        windows.append(window)
        controller.didOpenWindow(window)
        focus(window)
        return window
    }

    @discardableResult
    private func openTab(url: URL, in window: Window, active: Bool = true) -> Tab {
        let isExtensionPage = controller.extensionContext(for: url) != nil
        let configuration = isExtensionPage ? context.webViewConfiguration! : WKWebViewConfiguration()
        configuration.webExtensionController = controller
        configuration.websiteDataStore = controller.configuration.defaultWebsiteDataStore

        let tab = Tab(id: takeId(), window: window, configuration: configuration, controller: controller)
        window.tabs.append(tab)
        controller.didOpenTab(tab)
        if active || window.activeTab == nil {
            activate(tab)
        }
        tab.webView.load(URLRequest(url: url))
        return tab
    }

    private func activate(_ tab: Tab) {
        let previous = tab.window.activeTab
        tab.window.activeTab = tab
        tab.window.window.contentView = tab.webView
        controller.didActivateTab(tab, previousActiveTab: previous)
    }

    fileprivate func focus(_ window: Window) {
        focusedWindow = window
        controller.didFocusWindow(window)
    }

    fileprivate func close(_ tab: Tab) {
        let window = tab.window
        let isLastTab = window.tabs.count == 1
        controller.didCloseTab(tab, windowIsClosing: isLastTab)
        window.tabs.removeAll { $0 === tab }

        guard isLastTab else {
            if window.activeTab === tab {
                activate(window.tabs.last!)
            }
            return
        }
        windows.removeAll { $0 === window }
        controller.didCloseWindow(window)
        if let next = windows.first {
            focus(next)
        }
    }

    // MARK: What the extension asks the browser for

    func webExtensionController(
        _ controller: WKWebExtensionController, openWindowsFor context: WKWebExtensionContext
    ) -> [any WKWebExtensionWindow] {
        // The focused window comes first, as in Safari.
        windows.sorted { first, _ in first === focusedWindow }
    }

    func webExtensionController(
        _ controller: WKWebExtensionController, focusedWindowFor context: WKWebExtensionContext
    ) -> (any WKWebExtensionWindow)? {
        focusedWindow
    }

    func webExtensionController(
        _ controller: WKWebExtensionController,
        openNewWindowUsing configuration: WKWebExtension.WindowConfiguration,
        for context: WKWebExtensionContext,
        completionHandler: @escaping ((any WKWebExtensionWindow)?, (any Error)?) -> Void
    ) {
        // WebKit passes NaN for each part the extension leaves out.
        let asked = configuration.frame
        let fallback = Self.defaultFrame
        let frame = CGRect(
            x: asked.origin.x.isNaN ? fallback.origin.x : asked.origin.x,
            y: asked.origin.y.isNaN ? fallback.origin.y : asked.origin.y,
            width: asked.size.width.isNaN ? fallback.size.width : asked.size.width,
            height: asked.size.height.isNaN ? fallback.size.height : asked.size.height
        )

        let window = openWindow(type: configuration.windowType, frame: frame)
        for url in configuration.tabURLs {
            openTab(url: url, in: window)
        }
        completionHandler(window, nil)
    }

    func webExtensionController(
        _ controller: WKWebExtensionController,
        openNewTabUsing configuration: WKWebExtension.TabConfiguration,
        for context: WKWebExtensionContext,
        completionHandler: @escaping ((any WKWebExtensionTab)?, (any Error)?) -> Void
    ) {
        let window = configuration.window as? Window ?? focusedWindow!
        completionHandler(openTab(url: configuration.url!, in: window, active: configuration.shouldBeActive), nil)
    }

    func webExtensionController(
        _ controller: WKWebExtensionController,
        promptForPermissionMatchPatterns matchPatterns: Set<WKWebExtension.MatchPattern>,
        in tab: (any WKWebExtensionTab)?,
        for context: WKWebExtensionContext,
        completionHandler: @escaping (Set<WKWebExtension.MatchPattern>, Date?) -> Void
    ) {
        completionHandler(matchPatterns, nil)
    }
}

let browser = Browser()

func answer(_ fields: Fields) {
    let data = try! JSONSerialization.data(withJSONObject: fields, options: .fragmentsAllowed)
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}

Thread.detachNewThread {
    while let line = readLine() {
        let command = try! JSONSerialization.jsonObject(with: Data(line.utf8)) as! Fields
        DispatchQueue.main.async {
            Task { @MainActor in
                do {
                    answer(["id": command["id"]!, "result": try await browser.run(command) ?? NSNull()])
                } catch {
                    answer(["id": command["id"]!, "error": String(describing: error)])
                }
            }
        }
    }
    exit(0)
}

let webKitVersion = Bundle(for: WKWebView.self).object(forInfoDictionaryKey: "CFBundleVersion") ?? "unknown"
FileHandle.standardError.write(Data("WebKit \(webKitVersion)\n".utf8))

NSApplication.shared.setActivationPolicy(.prohibited)
NSApplication.shared.run()
