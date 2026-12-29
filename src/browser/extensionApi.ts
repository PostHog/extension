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

interface ExtensionBrowserApi {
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
            /** Missing in Firefox. */
            setAccessLevel?: (options: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void>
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
        /** Only Firefox answers with `data_collection`. */
        getAll: () => Promise<{ data_collection?: string[] }>
        onAdded: ExtensionEvent<() => void>
        onRemoved: ExtensionEvent<() => void>
    }
    action: {
        onClicked: ExtensionEvent<() => void>
    }
    /** Missing in Firefox, which has `sidebarAction`. */
    sidePanel?: {
        setPanelBehavior: (behavior: { openPanelOnActionClick: boolean }) => Promise<void>
        open: (options: { windowId: number }) => Promise<void>
    }
    /** Missing in Chrome, which has `sidePanel`. */
    sidebarAction?: {
        toggle: () => Promise<void>
    }
}

// Previews of the panel outside the extension install a fake extension API as `browser`, because every Chrome page already
// has a `chrome` object of its own.
export const extensionBrowser = ((globalThis as unknown as { browser?: ExtensionBrowserApi }).browser ??
    (globalThis as unknown as { chrome: ExtensionBrowserApi }).chrome) as ExtensionBrowserApi
