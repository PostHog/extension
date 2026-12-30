// Only Safari needs this file, except `followedWindowId`. Safari has no side panel, so there the panel is a window of its own.
import { createQueue } from '~/lib/utils/async'

import { type SafariExtensionApi, extensionBrowser } from './extensionApi'

// Don't rename: a panel that is already open during an update shares this key with the new background script.
const PANEL_WINDOWS_KEY = 'posthogPanelWindows'

const SITE_WINDOW_PARAM = 'window'

const PANEL_WIDTH = 420

const FALLBACK_HEIGHT = 800

/** The panel window of each browser window, by the browser window's ID. */
type PanelWindows = Record<string, number>

/** The browser window whose tabs the panel follows: the one its URL names in Safari, and its own in other browsers. */
export async function followedWindowId(): Promise<number | undefined> {
    const value = new URLSearchParams(location.search).get(SITE_WINDOW_PARAM)
    return value ? Number(value) : (await extensionBrowser.windows.getCurrent()).id
}

async function readPanelWindows(browser: SafariExtensionApi): Promise<PanelWindows> {
    return ((await browser.storage.session.get(PANEL_WINDOWS_KEY))[PANEL_WINDOWS_KEY] as PanelWindows | undefined) ?? {}
}

async function writePanelWindows(browser: SafariExtensionApi, panelWindows: PanelWindows): Promise<void> {
    await browser.storage.session.set({ [PANEL_WINDOWS_KEY]: panelWindows })
}

/** Opens the panel at the right edge of a browser window, or brings the one it already has to the front. */
async function openPanelWindow(browser: SafariExtensionApi, windowId: number): Promise<void> {
    const openPanel = (await readPanelWindows(browser))[windowId]
    if (openPanel !== undefined) {
        const focused = await browser.windows.update(openPanel, { focused: true }).then(
            () => true,
            () => false
        )
        if (focused) {
            return
        }
    }

    const { left = 0, top = 0, width = 0, height = FALLBACK_HEIGHT } = await browser.windows.get(windowId)
    const panel = await browser.windows.create({
        url: `${browser.runtime.getURL('panel.html')}?${SITE_WINDOW_PARAM}=${windowId}`,
        type: 'popup',
        width: PANEL_WIDTH,
        height,
        left: left + Math.max(width - PANEL_WIDTH, 0),
        top,
    })

    if (panel.id !== undefined) {
        await writePanelWindows(browser, { ...(await readPanelWindows(browser)), [windowId]: panel.id })
    }
}

// A double click on the button must not open two windows.
const enqueue = createQueue()

/** Opens the panel from the toolbar button, and closes it with the browser window it follows. */
export function openPanelInWindow(browser: SafariExtensionApi): void {
    browser.action.onClicked.addListener(({ windowId }) => {
        if (windowId !== undefined) {
            void enqueue(async () => await openPanelWindow(browser, windowId))
        }
    })

    browser.windows.onRemoved.addListener((closedId) => {
        void enqueue(async () => {
            const panelWindows = await readPanelWindows(browser)
            const panelId = panelWindows[closedId]
            const remaining = Object.entries(panelWindows).filter(
                ([windowId, openPanel]) => Number(windowId) !== closedId && openPanel !== closedId
            )
            await writePanelWindows(browser, Object.fromEntries(remaining))

            if (panelId !== undefined) {
                await browser.windows.remove(panelId).catch(() => undefined)
            }
        })
    })
}
