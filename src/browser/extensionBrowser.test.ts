import { APP_MESSAGE_OPEN_URL, APP_MESSAGE_PING } from '~/messaging/appMessages'

const createTab = vi.fn(async () => ({ id: 2 }))
const openSidePanel = vi.fn(async () => undefined)
const sidePanel = { open: openSidePanel, setPanelBehavior: async () => undefined }
const setStorage = vi.fn(async () => undefined)
const queryTabs = vi.fn(async () => [{ id: 5, url: 'https://example.com/' }])
const getCurrentWindow = vi.fn(async () => ({ id: 7 }))
const onActivated = { addListener: vi.fn(), removeListener: vi.fn() }
const onUpdated = { addListener: vi.fn(), removeListener: vi.fn() }

// `extensionBrowser.ts` reads `browser` when the module loads, so the fake goes in before the import.
;(globalThis as unknown as { browser: unknown }).browser = {
    tabs: { create: createTab, query: queryTabs, onActivated, onUpdated },
    windows: { getCurrent: getCurrentWindow },
    storage: { local: { set: setStorage, setAccessLevel: async () => undefined } },
}

describe('respondToAppMessage', () => {
    let respondToAppMessage: typeof import('./extensionBrowser').respondToAppMessage

    beforeAll(async () => {
        ;({ respondToAppMessage } = await import('./extensionBrowser'))
    })

    beforeEach(() => {
        createTab.mockClear()
        setStorage.mockClear()
        openSidePanel.mockReset()
    })

    test('answers a ping', async () => {
        await expect(respondToAppMessage({ type: APP_MESSAGE_PING }, {}, sidePanel)).resolves.toEqual({
            installed: true,
        })
    })

    test.each([
        ['an unknown message', { type: 'posthog-toolbar-extension:later-feature' }],
        ['a javascript URL', { type: APP_MESSAGE_OPEN_URL, url: 'javascript:alert(1)' }],
        ['a data URL', { type: APP_MESSAGE_OPEN_URL, url: 'data:text/html,hi' }],
        ['a missing URL', { type: APP_MESSAGE_OPEN_URL }],
    ])('ignores %s', (_, message) => {
        expect(respondToAppMessage(message, {}, sidePanel)).toBeUndefined()

        expect(createTab).not.toHaveBeenCalled()
    })

    test.each([
        ['opens', async () => undefined, true],
        ['refuses to open', async () => Promise.reject(new Error('user gesture required')), false],
    ])('opens the URL in a new tab when Chrome %s the side panel', async (_, open, panelOpened) => {
        openSidePanel.mockImplementation(open)

        const response = await respondToAppMessage(
            { type: APP_MESSAGE_OPEN_URL, url: 'https://example.com/' },
            { origin: 'https://eu.posthog.com', tab: { windowId: 7 } },
            sidePanel
        )

        expect(response).toEqual({ opened: true, panelOpened })
        expect(createTab).toHaveBeenCalledWith({ url: 'https://example.com/' })
        expect(openSidePanel).toHaveBeenCalledWith({ windowId: 7 })
        await vi.waitFor(() => expect(setStorage).toHaveBeenCalledWith({ posthogUiHost: 'https://eu.posthog.com' }))
    })

    test('answers that the tab opened when Chrome takes too long to open the side panel', async () => {
        vi.useFakeTimers()
        try {
            openSidePanel.mockImplementation(() => new Promise(() => undefined))

            const response = respondToAppMessage(
                { type: APP_MESSAGE_OPEN_URL, url: 'https://example.com/' },
                { tab: { windowId: 7 } },
                sidePanel
            )
            await vi.advanceTimersByTimeAsync(1000)

            await expect(response).resolves.toEqual({ opened: true, panelOpened: false })
        } finally {
            vi.useRealTimers()
        }
    })
})

describe('onActiveTabChange', () => {
    test.each([
        ['a tab switch', () => onActivated.addListener.mock.lastCall?.[0]({ tabId: 5, windowId: 7 })],
        ['a page load', () => onUpdated.addListener.mock.lastCall?.[0](5, { status: 'complete' }, { active: true })],
    ])('reports %s that comes before the panel knows its window', async (_, change) => {
        const { onActiveTabChange } = await import('./extensionBrowser')
        getCurrentWindow.mockReturnValueOnce(new Promise(() => undefined))
        const handler = vi.fn()

        onActiveTabChange(handler)
        change()

        await vi.waitFor(() => expect(handler).toHaveBeenCalledWith({ id: 5, url: 'https://example.com/' }))
    })

    test('ignores a tab switch in another window', async () => {
        const { onActiveTabChange } = await import('./extensionBrowser')
        const handler = vi.fn()

        onActiveTabChange(handler)
        await getCurrentWindow.mock.results.at(-1)?.value
        queryTabs.mockClear()
        onActivated.addListener.mock.lastCall?.[0]({ tabId: 9, windowId: 8 })

        expect(queryTabs).not.toHaveBeenCalled()
    })
})
