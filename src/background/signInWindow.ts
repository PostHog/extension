// Only Safari needs this file. It has no `identity`, so a window and a page on posthog.com do the same job. Safari also
// stops the background page after 30 seconds, and the consent screen can take longer. So nothing waits in memory: the
// sign-in is in session storage, and a tab event starts the background page again.
import type { SafariExtensionApi } from '~/browser/extensionApi'
import { createQueue } from '~/lib/utils/async'

import { type AuthorizationRequest, isCallbackFor } from './oauth'

// Don't rename: a background page that restarts after an update reads this key to finish a sign-in.
const PENDING_KEY = 'posthogPendingSignIn'

const WINDOW_SIZE = { width: 520, height: 720 }

export interface PendingSignIn {
    uiHost: string
    request: AuthorizationRequest
    /** Undefined until the browser says which tab it opened. */
    tabId?: number
}

/** `callbackUrl` is undefined when the person closed the window first. */
type SignInHandler = (signIn: PendingSignIn, callbackUrl: string | undefined) => Promise<void>

// Tab events can arrive together, and only one of them may finish the sign-in.
const enqueue = createQueue()

async function readPending({ storage }: SafariExtensionApi): Promise<PendingSignIn | undefined> {
    return (await storage.session.get(PENDING_KEY))[PENDING_KEY] as PendingSignIn | undefined
}

/** Hands the pending sign-in to the first caller whose `matches` accepts it. */
async function takePending(
    browser: SafariExtensionApi,
    matches: (signIn: PendingSignIn) => boolean
): Promise<PendingSignIn | undefined> {
    return await enqueue(async () => {
        const pending = await readPending(browser)
        if (!pending || !matches(pending)) {
            return undefined
        }

        await browser.storage.session.remove(PENDING_KEY)
        return pending
    })
}

async function closeTab(browser: SafariExtensionApi, tabId: number | undefined): Promise<void> {
    if (tabId !== undefined) {
        await browser.tabs.remove(tabId).catch(() => undefined)
    }
}

/**
 * Opens PostHog's consent screen in a window. `listenForSignIns` handles what happens there. It returns false when the
 * window is already gone.
 */
export async function openSignInWindow(
    browser: SafariExtensionApi,
    uiHost: string,
    request: AuthorizationRequest
): Promise<boolean> {
    // The person starts again when they lost the window, so the new one takes the place of the old one.
    const replaced = await enqueue(async () => {
        const previous = await readPending(browser)
        await browser.storage.session.set({ [PENDING_KEY]: { uiHost, request } satisfies PendingSignIn })
        return previous
    })
    await closeTab(browser, replaced?.tabId)

    const isThisSignIn = (pending: PendingSignIn | undefined): boolean => pending?.request.state === request.state
    const { id: windowId, tabs } = await browser.windows
        .create({ url: request.url, type: 'popup', ...WINDOW_SIZE })
        .catch((): { id?: number; tabs?: { id?: number }[] } => ({}))
    const tabId = tabs?.[0]?.id
    await enqueue(async () => {
        const pending = await readPending(browser)
        if (pending && isThisSignIn(pending)) {
            await browser.storage.session.set({ [PENDING_KEY]: { ...pending, tabId } })
        }
    })

    // A window that closed before this point sent its event before the sign-in knew its tab.
    const isOpen = tabId !== undefined && (await browser.tabs.query({ windowId })).length > 0
    return isOpen || !(await takePending(browser, isThisSignIn))
}

/** Call it when the background page starts, because Safari starts the page again only for listeners from then. */
export function listenForSignIns(browser: SafariExtensionApi, onFinished: SignInHandler): void {
    browser.tabs.onUpdated.addListener((tabId, { url }) => {
        if (!url) {
            return
        }

        // The page does load, so its server sees the code. The code is useless without the PKCE verifier, which never
        // leaves the extension.
        void takePending(browser, ({ request }) => isCallbackFor(url, request)).then(async (signIn) => {
            if (signIn) {
                await closeTab(browser, tabId)
                await onFinished(signIn, url)
            }
        })
    })

    browser.tabs.onRemoved.addListener((tabId) => {
        void takePending(browser, (pending) => pending.tabId === tabId).then(async (signIn) => {
            if (signIn) {
                await onFinished(signIn, undefined)
            }
        })
    })
}
