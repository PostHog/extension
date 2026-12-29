// Chrome exposes the promise-based `chrome.*` namespace to Manifest V3 extensions, and Firefox exposes `browser.*`.
// Only the calls this extension makes are typed here.
export interface ExtensionTab {
    id?: number
    url?: string
}

export interface MessageSender {
    id?: string
    url?: string
    frameId?: number
    tab?: { id?: number }
}

// Returning true keeps sendResponse open for an async response.
type RuntimeMessageListener = (
    message: unknown,
    sender: MessageSender,
    sendResponse: (response: unknown) => void
) => boolean | void

export interface ExternalMessageSender {
    origin?: string
    tab?: { windowId?: number }
}

type ExternalMessageListener = (
    message: unknown,
    sender: ExternalMessageSender,
    sendResponse: (response: unknown) => void
) => boolean | void

export interface ExtensionPermissions {
    origins: string[]
}

export interface TabActiveInfo {
    tabId: number
    windowId: number
}

export interface TabChangeInfo {
    url?: string
    status?: string
}

export interface ExtensionPort {
    name: string
    postMessage: (message: unknown) => void
    disconnect: () => void
    onMessage: ExtensionEvent<(message: unknown) => void>
    onDisconnect: ExtensionEvent<() => void>
}

interface ExtensionEvent<Listener> {
    addListener: (listener: Listener) => void
    removeListener: (listener: Listener) => void
}

/** What Chrome and Firefox have in common. */
interface SharedExtensionApi {
    tabs: {
        query: (query: { active: true; windowId?: number; currentWindow?: true }) => Promise<ExtensionTab[]>
        create: (properties: { url: string; active?: boolean }) => Promise<ExtensionTab>
        remove: (tabId: number) => Promise<void>
        connect: (tabId: number, connectInfo: { name: string }) => ExtensionPort
        sendMessage: (tabId: number, message: unknown) => Promise<unknown>
        onActivated: ExtensionEvent<(activeInfo: TabActiveInfo) => void>
        onRemoved: ExtensionEvent<(tabId: number) => void>
        onUpdated: ExtensionEvent<
            (
                tabId: number,
                changeInfo: TabChangeInfo,
                tab: ExtensionTab & { active?: boolean; windowId?: number }
            ) => void
        >
    }
    windows: {
        getCurrent: () => Promise<{ id?: number }>
    }
    storage: {
        local: {
            get: (key: string) => Promise<Record<string, unknown>>
            set: (items: Record<string, unknown>) => Promise<void>
        }
        /** The browser keeps it in memory, and content scripts can't read it by default. */
        session: {
            get: (key: string) => Promise<Record<string, unknown>>
            set: (items: Record<string, unknown>) => Promise<void>
            remove: (key: string) => Promise<void>
        }
    }
    identity: {
        getRedirectURL: () => string
        launchWebAuthFlow: (details: { url: string; interactive: boolean }) => Promise<string | undefined>
    }
    scripting: {
        executeScript: <Args extends unknown[], Result>(injection: {
            target: { tabId: number }
            files?: string[]
            world?: 'ISOLATED' | 'MAIN'
            func?: (...args: Args) => Result
            args?: Args
        }) => Promise<{ result?: Result }[]>
    }
    runtime: {
        id: string
        sendMessage: (message: unknown) => Promise<unknown>
        onMessage: {
            addListener: (listener: RuntimeMessageListener) => void
        }
        onConnect: ExtensionEvent<(port: ExtensionPort) => void>
        onMessageExternal: ExtensionEvent<ExternalMessageListener>
        getURL: (path: string) => string
    }
    permissions: {
        contains: (permissions: ExtensionPermissions) => Promise<boolean>
        request: (permissions: ExtensionPermissions) => Promise<boolean>
    }
    action: {
        onClicked: ExtensionEvent<() => void>
    }
}

export interface ChromeExtensionApi extends SharedExtensionApi {
    storage: SharedExtensionApi['storage'] & {
        local: {
            setAccessLevel: (options: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void>
        }
    }
    sidePanel: {
        setPanelBehavior: (behavior: { openPanelOnActionClick: boolean }) => Promise<void>
        open: (options: { windowId: number }) => Promise<void>
    }
}

export interface FirefoxExtensionApi extends SharedExtensionApi {
    permissions: SharedExtensionApi['permissions'] & {
        getAll: () => Promise<{ data_collection: string[] }>
        onAdded: ExtensionEvent<() => void>
        onRemoved: ExtensionEvent<() => void>
    }
    sidebarAction: {
        toggle: () => Promise<void>
    }
}

type ExtensionBrowserApi = ChromeExtensionApi | FirefoxExtensionApi

// Previews of the panel outside the extension install a fake extension API as `browser`, because every Chrome page already
// has a `chrome` object of its own.
export const extensionBrowser =
    (globalThis as unknown as { browser?: ExtensionBrowserApi }).browser ??
    (globalThis as unknown as { chrome: ExtensionBrowserApi }).chrome

// Every browser runs the same bundle, so it finds out at runtime which one it's in. Search for these names to see all the
// code that only one browser needs. Only `scripts/manifest.mjs` differs apart from that.
export const isChrome = (browser: ExtensionBrowserApi): browser is ChromeExtensionApi => 'sidePanel' in browser
export const isFirefox = (browser: ExtensionBrowserApi): browser is FirefoxExtensionApi => 'sidebarAction' in browser
