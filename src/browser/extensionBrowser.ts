import { asRecord } from '~/lib/utils/records'
import { APP_MESSAGE_OPEN_URL, APP_MESSAGE_PING, OpenUrlResponse, PingResponse } from '~/messaging/appMessages'
import { PAGE_TOOLBAR_PORT } from '~/messaging/pageToolbarBridge'

import {
    type ChromeExtensionApi,
    ExtensionPort,
    ExtensionTab,
    ExternalMessageSender,
    TabActiveInfo,
    TabChangeInfo,
    extensionBrowser,
    isChrome,
    isFirefox,
} from './extensionApi'
import { followedWindowId, openPanelInWindow } from './panelWindow'
import { readPrivate, writePrivate } from './privateStorage'
import { connectOrigins } from './siteAccess'

// pinned: extension storage key, renaming it resets the saved PostHog host
const UI_HOST_STORAGE_KEY = 'posthogUiHost'

const CONTENT_SCRIPT_FILE = 'content.js'

/** Each browser shows the panel in another place: Chrome's side panel, Firefox's sidebar, or a window in Safari. */
export function openPanelFromToolbarButton(): void {
    if (isChrome(extensionBrowser)) {
        void extensionBrowser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
    } else if (isFirefox(extensionBrowser)) {
        // Firefox opens its sidebar only from a click listener.
        const { action, sidebarAction } = extensionBrowser
        action.onClicked.addListener(() => void sidebarAction.toggle())
    } else {
        // Safari has no place for a panel next to the page.
        openPanelInWindow(extensionBrowser)
    }
}

/**
 * Answers the PostHog app, which the manifest lets message the extension through `externally_connectable`. Firefox
 * ignores that key and lets every other extension send these messages instead, so there nothing listens. The app looks
 * for the extension only by its Chrome ID, so nothing listens in Safari either.
 */
export function listenForAppMessages(): void {
    if (!isChrome(extensionBrowser)) {
        return
    }

    const { sidePanel } = extensionBrowser
    extensionBrowser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
        const response = respondToAppMessage(message, sender, sidePanel)
        if (!response) {
            return false
        }

        void response.then(sendResponse)
        return true
    })
}

/** `undefined` for a message this version doesn't know, so it ignores what a newer app build sends. */
export function respondToAppMessage(
    message: unknown,
    sender: ExternalMessageSender,
    sidePanel: ChromeExtensionApi['sidePanel']
): Promise<PingResponse | OpenUrlResponse> | undefined {
    const { type, url } = asRecord(message)
    if (type === APP_MESSAGE_PING) {
        return Promise.resolve({ installed: true })
    }

    if (type === APP_MESSAGE_OPEN_URL && typeof url === 'string' && isWebUrl(url)) {
        // The panel signs in to the host the user opened it from, for example EU Cloud on a fresh install.
        if (sender.origin) {
            void setStoredUiHost(sender.origin)
        }

        const windowId = sender.tab?.windowId
        // Called before any await, so Chrome can still count the click in the app as the user action it requires.
        const panelOpened =
            windowId === undefined
                ? Promise.resolve(false)
                : withTimeout(
                      sidePanel.open({ windowId }).then(
                          () => true,
                          () => false
                      ),
                      PANEL_OPEN_TIMEOUT_MS,
                      false
                  )
        return extensionBrowser.tabs.create({ url }).then(
            async () => ({ opened: true, panelOpened: await panelOpened }),
            async () => ({ opened: false, panelOpened: await panelOpened })
        )
    }

    return undefined
}

// The app gives up after a few seconds, so a slow panel must not hold back the answer that the tab opened.
const PANEL_OPEN_TIMEOUT_MS = 1000

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
    return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), timeoutMs))])
}

function isWebUrl(url: string): boolean {
    try {
        const { protocol } = new URL(url)
        return protocol === 'https:' || protocol === 'http:'
    } catch {
        return false
    }
}

export async function getActiveTab(): Promise<ExtensionTab | null> {
    const [tab] = await extensionBrowser.tabs.query({ active: true, windowId: await followedWindowId() })
    return tab ?? null
}

/** Returns a function that removes the listeners. */
export function onActiveTabChange(handler: (tab: ExtensionTab | null) => void): () => void {
    let followedId: number | undefined
    void followedWindowId().then((id) => {
        followedId = id
    })

    const readActiveTab = (): void => void getActiveTab().then(handler, () => handler(null))

    // Until the panel knows its window, any change can be in it, so it reads its active tab again.
    const onActivated = ({ windowId }: TabActiveInfo): void => {
        if (followedId === undefined || windowId === followedId) {
            readActiveTab()
        }
    }

    const onUpdated = (
        _tabId: number,
        changeInfo: TabChangeInfo,
        tab: ExtensionTab & { active?: boolean; windowId?: number }
    ): void => {
        // A reload keeps the URL but removes everything the extension added to the page.
        if (!tab.active || !(changeInfo.url || changeInfo.status === 'complete')) {
            return
        }

        if (followedId === undefined) {
            readActiveTab()
        } else if (tab.windowId === followedId) {
            handler(tab)
        }
    }

    extensionBrowser.tabs.onActivated.addListener(onActivated)
    extensionBrowser.tabs.onUpdated.addListener(onUpdated)
    return () => {
        extensionBrowser.tabs.onActivated.removeListener(onActivated)
        extensionBrowser.tabs.onUpdated.removeListener(onUpdated)
    }
}

export async function openTab(url: string): Promise<void> {
    await extensionBrowser.tabs.create({ url, windowId: await followedWindowId() })
}

/** Private, because the extension sends its tokens to this host. */
export async function getStoredUiHost(): Promise<string | null> {
    const value = await readPrivate(UI_HOST_STORAGE_KEY)
    return typeof value === 'string' ? value : null
}

export async function setStoredUiHost(uiHost: string): Promise<void> {
    await writePrivate(UI_HOST_STORAGE_KEY, uiHost)
}

/** Safari starts without access to any site, and in every browser the person can take it back. */
export async function hasHostPermission(uiHost: string): Promise<boolean> {
    return await extensionBrowser.permissions.contains({ origins: connectOrigins(uiHost) })
}

/** Must run inside the click handler: browsers show the permission prompt only for a user gesture. */
export async function requestHostPermission(uiHost: string): Promise<boolean> {
    return await extensionBrowser.permissions.request({ origins: connectOrigins(uiHost) })
}

const DOCUMENT_ID_KEY = '__posthogExtensionDocumentId'

/** Runs in the content script. Returns false when the document already has one. */
export function claimDocument(): boolean {
    const contentGlobal = globalThis as unknown as Record<string, string | undefined>
    if (contentGlobal[DOCUMENT_ID_KEY]) {
        return false
    }

    contentGlobal[DOCUMENT_ID_KEY] = crypto.randomUUID()
    return true
}

/**
 * Which document the tab shows, or null when it has no content script. It reads a variable, because Safari sometimes
 * never answers a message to a content script that has just started.
 */
export async function readDocumentId(tabId: number): Promise<string | null> {
    return await extensionBrowser.scripting
        .executeScript({
            target: { tabId },
            func: (key: string) => (globalThis as unknown as Record<string, string | undefined>)[key] ?? null,
            args: [DOCUMENT_ID_KEY],
        })
        .then(
            ([frame]) => frame?.result ?? null,
            () => null
        )
}

export async function ensureContentScript(tabId: number): Promise<void> {
    if ((await readDocumentId(tabId)) === null) {
        await extensionBrowser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_FILE] })
    }
}

export function extensionFileUrl(path: string): string {
    return extensionBrowser.runtime.getURL(path)
}

export function connectToPageToolbar(tabId: number): ExtensionPort {
    return extensionBrowser.tabs.connect(tabId, { name: PAGE_TOOLBAR_PORT })
}

export function onPageToolbarConnect(handler: (port: ExtensionPort) => void): void {
    extensionBrowser.runtime.onConnect.addListener((port) => {
        if (port.name === PAGE_TOOLBAR_PORT) {
            handler(port)
        }
    })
}

const PAGE_AGENT_FILE = 'page-agent.js'

/** Runs the page agent in the page's own world, where it can call the page's posthog-js for the content script. */
export async function injectPageAgent(tabId: number): Promise<void> {
    await extensionBrowser.scripting.executeScript({ target: { tabId }, world: 'MAIN', files: [PAGE_AGENT_FILE] })
}
