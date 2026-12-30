import type { SafariExtensionApi, TabChangeInfo } from '~/browser/extensionApi'
import { type FakeEvent, fakeEvent, fakeStorageArea } from '~/test/fakeExtension'

import type { AuthorizationRequest } from './oauth'
import { listenForSignIns, openSignInWindow } from './signInWindow'

const UI_HOST = 'https://us.posthog.com'
const REDIRECT_URI = 'https://posthog.com/oauth/browser-extension/callback'
const SIGN_IN_TAB = 7
const OTHER_TAB = 8

const requestWith = (state: string): AuthorizationRequest => ({
    url: `${UI_HOST}/oauth/authorize/?state=${state}`,
    state,
    verifier: 'verifier',
    redirectUri: REDIRECT_URI,
})
const REQUEST = requestWith('xyz')
const CALLBACK_URL = `${REDIRECT_URI}?code=abc&state=xyz`

interface FakeSafari {
    browser: SafariExtensionApi
    session: ReturnType<typeof fakeStorageArea>
    onUpdated: FakeEvent<[number, TabChangeInfo]>
    onRemoved: FakeEvent<[number]>
    openTabs: Set<number>
    whileOpening: () => void
}

/** Safari with one window, whose tab is `SIGN_IN_TAB`. */
function fakeSafari(): FakeSafari {
    const onUpdated = fakeEvent<[number, TabChangeInfo]>()
    const onRemoved = fakeEvent<[number]>()
    const session = fakeStorageArea()
    const openTabs = new Set<number>()
    const safari: FakeSafari = {
        browser: {
            storage: { session },
            tabs: {
                onUpdated,
                onRemoved,
                remove: async (tabId: number) => void openTabs.delete(tabId),
                query: async () => [...openTabs].map((id) => ({ id })),
            },
            windows: {
                create: async () => {
                    openTabs.add(SIGN_IN_TAB)
                    safari.whileOpening()
                    return { id: 1, tabs: [{ id: SIGN_IN_TAB }] }
                },
            },
        } as unknown as SafariExtensionApi,
        session,
        onUpdated,
        onRemoved,
        openTabs,
        whileOpening: () => undefined,
    }
    return safari
}

describe('a sign-in in Safari', () => {
    let safari: FakeSafari
    let onFinished: ReturnType<typeof vi.fn<Parameters<typeof listenForSignIns>[1]>>

    beforeEach(() => {
        safari = fakeSafari()
        onFinished = vi.fn(async () => undefined)
        listenForSignIns(safari.browser, onFinished)
    })

    const open = async (request = REQUEST): Promise<boolean> => await openSignInWindow(safari.browser, UI_HOST, request)

    const closeTab = (tabId: number): void => {
        safari.openTabs.delete(tabId)
        safari.onRemoved.emit(tabId)
    }

    test('ends with the redirect that answers it, once, and closes the window', async () => {
        await expect(open()).resolves.toBe(true)

        safari.onUpdated.emit(OTHER_TAB, { url: `${REDIRECT_URI}?code=other&state=other` })
        safari.onUpdated.emit(SIGN_IN_TAB, { url: `${REDIRECT_URI}.evil.example/?code=other&state=xyz` })
        safari.onUpdated.emit(SIGN_IN_TAB, { url: CALLBACK_URL })
        safari.onUpdated.emit(SIGN_IN_TAB, { url: CALLBACK_URL })

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled())
        closeTab(SIGN_IN_TAB)
        expect(onFinished.mock.calls).toEqual([
            [expect.objectContaining({ uiHost: UI_HOST, request: REQUEST }), CALLBACK_URL],
        ])
        expect(safari.openTabs.size).toBe(0)
        expect(safari.session.contents).toEqual({})
    })

    test('ends after the background page stopped and started again', async () => {
        await open()
        const restarted = { ...fakeSafari(), session: safari.session }
        const browser = { ...restarted.browser, storage: safari.browser.storage }
        const onFinishedLater = vi.fn(async () => undefined)
        listenForSignIns(browser, onFinishedLater)

        restarted.onUpdated.emit(SIGN_IN_TAB, { url: CALLBACK_URL })

        await vi.waitFor(() => expect(onFinishedLater).toHaveBeenCalledWith(expect.anything(), CALLBACK_URL))
    })

    test('ends without a URL when the person closes the window', async () => {
        await open()

        closeTab(OTHER_TAB)
        closeTab(SIGN_IN_TAB)

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
        expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ tabId: SIGN_IN_TAB }), undefined)
    })

    test('does not wait for a window that closed before the browser named its tab', async () => {
        safari.whileOpening = () => closeTab(SIGN_IN_TAB)

        await expect(open()).resolves.toBe(false)

        expect(safari.session.contents).toEqual({})
    })

    test('keeps a redirect that arrives before the browser names the tab', async () => {
        safari.whileOpening = () => safari.onUpdated.emit(SIGN_IN_TAB, { url: CALLBACK_URL })

        await expect(open()).resolves.toBe(true)

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(expect.anything(), CALLBACK_URL))
    })

    test('starts again when the person asks for another window', async () => {
        await open()
        await open(requestWith('second'))

        safari.onUpdated.emit(SIGN_IN_TAB, { url: CALLBACK_URL })
        safari.onUpdated.emit(SIGN_IN_TAB, { url: `${REDIRECT_URI}?code=abc&state=second` })

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
        expect(onFinished).toHaveBeenCalledWith(
            expect.objectContaining({ request: requestWith('second') }),
            expect.stringContaining('second')
        )
    })
})
