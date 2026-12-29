import { type IdentityApi, extensionBrowser, isSafari } from '~/browser/extensionApi'
import { announceSessionEnd } from '~/browser/sessionEnd'
import type { SessionKey, SignInFailure } from '~/messaging/backgroundMessages'

import {
    CLIENT_ID,
    IssuedTokens,
    TokenRequestError,
    createAuthorizationRequest,
    exchangeCode,
    readAuthorizationCode,
    refreshTokens,
    revokeToken,
    singleScopedTeam,
} from './oauth'
import { StoredSession, getSession, replaceSession, saveSession, sessionId } from './sessionStore'
import { type PendingSignIn, openSignInWindow } from './signInWindow'

const PUBLISHED_CLIENT_ID = 'https://posthog.com/.well-known/oauth/browser-extension/client-metadata.json'

// The published client allows only these. Each browser derives its own from the extension's ID in its store.
const CHROME_REDIRECT_URI = 'https://khajokjedaapggnioajbdaoaaedaaoeg.chromiumapp.org/'
const FIREFOX_REDIRECT_URI = 'https://0fcf7801b0630b8dd302c9836fa93039fe3bbeb9.extensions.allizom.org/'
const PUBLISHED_REDIRECT_URIS = [
    CHROME_REDIRECT_URI,
    FIREFOX_REDIRECT_URI,
    // A page on posthog.com, because Safari gives extensions no redirect URL.
    __POSTHOG_EXTENSION_SAFARI_REDIRECT_URI__,
]

// What Chrome, then Firefox, says when the sign-in page doesn't load.
const PAGE_FAILED_MESSAGES = ['could not be loaded', 'Invalid request']

// Refreshing shortly before the token expires saves a request that would come back with a 401.
const EXPIRY_MARGIN_MS = 60_000

class SignInError extends Error {
    constructor(readonly reason: SignInFailure) {
        super(reason)
    }
}

function toStoredSession(tokens: IssuedTokens): StoredSession {
    return {
        clientId: CLIENT_ID,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
    }
}

export type SignInResult = { status: 'signed-in'; teamId: number } | { status: 'failed'; reason: SignInFailure }

let signInInProgress = false

/**
 * Opens PostHog's consent screen, where the person picks a project. Call it only for a click: it opens a window.
 * `waiting` means that `listenForSignIns` reports the result.
 */
export async function signIn(uiHost: string): Promise<SignInResult | { status: 'waiting' }> {
    if (signInInProgress) {
        return { status: 'failed', reason: 'cancelled' }
    }

    signInInProgress = true
    try {
        const browser = extensionBrowser
        const request = await createAuthorizationRequest(uiHost, getRedirectUri())
        // Safari has no `identity`.
        if (isSafari(browser)) {
            const isOpen = await openSignInWindow(browser, uiHost, request)
            return isOpen ? { status: 'waiting' } : { status: 'failed', reason: 'cancelled' }
        }

        return await finishSignIn({ uiHost, request }, await openAuthorizationPage(browser.identity, request.url))
    } catch (error) {
        return toFailure(error)
    } finally {
        signInInProgress = false
    }
}

const toFailure = (error: unknown): SignInResult => ({
    status: 'failed',
    reason: error instanceof SignInError ? error.reason : 'rejected',
})

/** Stores the tokens for the URL that PostHog redirected to, which is undefined when the person closed the window. */
export async function finishSignIn(signIn: PendingSignIn, callbackUrl: string | undefined): Promise<SignInResult> {
    try {
        return { status: 'signed-in', teamId: await redeemCallback(signIn, callbackUrl) }
    } catch (error) {
        return toFailure(error)
    }
}

async function redeemCallback({ uiHost, request }: PendingSignIn, callbackUrl: string | undefined): Promise<number> {
    if (!callbackUrl || new URL(callbackUrl).searchParams.get('error') === 'access_denied') {
        throw new SignInError('cancelled')
    }

    const code = readAuthorizationCode(callbackUrl, request, uiHost)
    if (!code) {
        throw new SignInError('rejected')
    }

    const tokens = await exchangeCode(uiHost, code, request)
    const teamId = singleScopedTeam(tokens)
    if (teamId === null) {
        throw new SignInError('not-one-project')
    }

    await saveSession({ uiHost, teamId }, toStoredSession(tokens))
    return teamId
}

function getRedirectUri(): string {
    const redirectUri = isSafari(extensionBrowser)
        ? __POSTHOG_EXTENSION_SAFARI_REDIRECT_URI__
        : extensionBrowser.identity.getRedirectURL()
    if (CLIENT_ID === PUBLISHED_CLIENT_ID && !PUBLISHED_REDIRECT_URIS.includes(redirectUri)) {
        throw new SignInError('unregistered-extension')
    }

    return redirectUri
}

async function openAuthorizationPage(identity: IdentityApi, url: string): Promise<string | undefined> {
    try {
        return await identity.launchWebAuthFlow({ url, interactive: true })
    } catch (error) {
        // Browsers tell the two apart only in the message.
        const pageFailed =
            error instanceof Error && PAGE_FAILED_MESSAGES.some((message) => error.message.includes(message))
        throw new SignInError(pageFailed ? 'page-unavailable' : 'cancelled')
    }
}

/** `signed-out` means the person must sign in again. `unavailable` means a later try can work. */
type RefreshResult =
    | { status: 'refreshed'; session: StoredSession }
    | { status: 'signed-out' }
    | { status: 'unavailable' }

const refreshes = new Map<string, Promise<RefreshResult>>()

/** PostHog replaces the refresh token each time, so requests that need a new token at once share one refresh. */
function refresh(key: SessionKey, stale: StoredSession): Promise<RefreshResult> {
    const id = sessionId(key)
    const running = refreshes.get(id)
    if (running) {
        return running
    }

    const started = runRefresh(key, stale).finally(() => refreshes.delete(id))
    refreshes.set(id, started)
    return started
}

async function runRefresh(key: SessionKey, stale: StoredSession): Promise<RefreshResult> {
    // Another request may have finished a refresh, or the person signed in again, since the caller read its token.
    const current = await getSession(key)
    if (!current) {
        return { status: 'signed-out' }
    }

    if (current.accessToken !== stale.accessToken) {
        return { status: 'refreshed', session: current }
    }

    if (!current.refreshToken) {
        await dropRefusedSession(key, current)
        return { status: 'signed-out' }
    }

    let tokens: IssuedTokens
    try {
        tokens = await refreshTokens(key.uiHost, current.refreshToken)
    } catch (error) {
        const refused = error instanceof TokenRequestError && (error.status === 400 || error.status === 401)
        if (!refused) {
            return { status: 'unavailable' }
        }

        await dropRefusedSession(key, current)
        return { status: 'signed-out' }
    }

    if (tokens.scopedTeams && singleScopedTeam(tokens) !== key.teamId) {
        await dropRefusedSession(key, current)
        return { status: 'signed-out' }
    }

    const session = toStoredSession({ ...tokens, refreshToken: tokens.refreshToken ?? current.refreshToken })
    await replaceSession(key, current.accessToken, session)
    return { status: 'refreshed', session }
}

async function dropRefusedSession(key: SessionKey, { accessToken }: StoredSession): Promise<void> {
    await replaceSession(key, accessToken, null)
    announceSessionEnd(key)
}

/** Signs out of the project. The tokens leave the extension first, so it works without a connection too. */
export async function endSession(key: SessionKey): Promise<void> {
    // A refresh would bring tokens that nobody revokes.
    await refreshes.get(sessionId(key))
    const session = await getSession(key)
    if (!session) {
        return
    }

    await replaceSession(key, session.accessToken, null)
    await revokeToken(key.uiHost, session.refreshToken ?? session.accessToken).catch(() => undefined)
}

export type AuthorizedFetchResult =
    | { status: 'response'; response: Response }
    | { status: 'signed-out' }
    | { status: 'unavailable' }

/**
 * Sends a request with the session's token, and once more with a new token after a 401. PostHog also answers 401 when
 * the person lost access to the project. A refresh doesn't bring that back, so a second 401 ends the session.
 */
export async function authorizedFetch(
    key: SessionKey,
    url: URL,
    init: RequestInit,
    /** For each request on its own, so a slow refresh leaves the next request its full time. */
    timeoutMs?: number
): Promise<AuthorizedFetchResult> {
    const send = async (accessToken: string): Promise<Response> =>
        await sendWithToken(
            url,
            timeoutMs === undefined ? init : { ...init, signal: AbortSignal.timeout(timeoutMs) },
            accessToken
        )
    let session = await getSession(key)
    if (!session) {
        return { status: 'signed-out' }
    }

    let refreshed = false
    if (session.expiresAt !== null && session.expiresAt - EXPIRY_MARGIN_MS < Date.now()) {
        const result = await refresh(key, session)
        if (result.status !== 'refreshed') {
            return result
        }

        session = result.session
        refreshed = true
    }

    let response = await send(session.accessToken)
    if (response.status === 401 && !refreshed) {
        const result = await refresh(key, session)
        if (result.status !== 'refreshed') {
            return result
        }

        session = result.session
        response = await send(session.accessToken)
    }

    if (response.status === 401) {
        await dropRefusedSession(key, session)
        return { status: 'signed-out' }
    }

    return { status: 'response', response }
}

async function sendWithToken(url: URL, init: RequestInit, accessToken: string): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${accessToken}`)
    return await fetch(url, {
        ...init,
        headers,
        // The token is the only credential, and a redirect could send it to another host.
        credentials: 'omit',
        redirect: 'error',
    })
}
