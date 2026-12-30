import { announceSessionEnd, onSessionEnd } from '~/browser/sessionEnd'
import type { SessionKey } from '~/messaging/backgroundMessages'
import { FakeExtension, installFakeExtension } from '~/test/fakeExtension'

import { authorizedFetch, signIn } from './session'
import { StoredSession, getSession, saveSession } from './sessionStore'
import { approvedRedirect, testSession } from './testSessions'

const KEY = { uiHost: 'https://us.posthog.com', teamId: 7 }
const OTHER_KEY = { ...KEY, teamId: 8 }
const TOKEN_URL = 'https://us.posthog.com/oauth/token/'
const API_URL = new URL('https://us.posthog.com/api/projects/7/actions/')
const HOUR_MS = 3_600_000

const session = (overrides: Partial<StoredSession> = {}): StoredSession =>
    testSession({ accessToken: 'old-access', expiresAt: Date.now() + HOUR_MS, ...overrides })

const newTokens = (overrides: object = {}): object => ({
    access_token: 'new-access',
    refresh_token: 'new-refresh',
    expires_in: 3600,
    scoped_teams: [7],
    ...overrides,
})

/** PostHog, which accepts `validToken` and answers every token request with `answerToken`. */
function mockPostHog(validToken: string | null, answerToken: () => Response | Promise<Response>): void {
    global.fetch = vi.fn(async (url, init) => {
        if (String(url) === TOKEN_URL) {
            return await answerToken()
        }

        const authorized = new Headers(init?.headers).get('Authorization') === `Bearer ${validToken}`
        return authorized ? Response.json({ results: [] }) : new Response('{}', { status: 401 })
    })
}

const requestsTo = (url: string): number =>
    vi.mocked(fetch).mock.calls.filter(([target]) => String(target) === url).length

let extension: FakeExtension

beforeEach(() => {
    extension = installFakeExtension()
})

describe('signIn', () => {
    const answerConsent = (answer: (authorizeUrl: URL) => string | Promise<string>): void => {
        extension.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => await answer(new URL(url)))
    }

    const approve = (authorizeUrl: URL): string => approvedRedirect(extension, authorizeUrl.href)

    test('stores the tokens under the host and the project the person picked', async () => {
        answerConsent(approve)
        mockPostHog(null, () => Response.json(newTokens()))

        await expect(signIn(KEY.uiHost)).resolves.toEqual({ status: 'signed-in', teamId: 7 })

        await expect(getSession(KEY)).resolves.toMatchObject({ accessToken: 'new-access', refreshToken: 'new-refresh' })
        await expect(getSession({ ...KEY, uiHost: 'https://eu.posthog.com' })).resolves.toBeNull()
    })

    test.each([[[]], [[7, 8]], [undefined]])('stores nothing when the token covers the projects %j', async (teams) => {
        answerConsent(approve)
        mockPostHog(null, () => Response.json(newTokens({ scoped_teams: teams })))

        await expect(signIn(KEY.uiHost)).resolves.toEqual({ status: 'failed', reason: 'not-one-project' })

        expect(extension.storage.local.contents).toEqual({})
    })

    test.each<[string, (authorizeUrl: URL) => string | Promise<string>, string]>([
        ['another state', () => `${extension.identity.getRedirectURL()}?code=the-code&state=other`, 'rejected'],
        ['another issuer', (url) => `${approve(url)}&iss=https://example.com`, 'rejected'],
        ['a refusal', () => `${extension.identity.getRedirectURL()}?error=access_denied`, 'cancelled'],
        ['a closed window', () => Promise.reject(new Error('The user did not approve access.')), 'cancelled'],
        [
            'a page that fails to load',
            () => Promise.reject(new Error('Authorization page could not be loaded.')),
            'page-unavailable',
        ],
    ])('sends no code after %s', async (_, answer, reason) => {
        answerConsent(answer)
        mockPostHog(null, () => Response.json(newTokens()))

        await expect(signIn(KEY.uiHost)).resolves.toEqual({ status: 'failed', reason })

        expect(fetch).not.toHaveBeenCalled()
    })

    test('opens no window in a copy of the extension that the client does not know', async () => {
        extension.identity.getRedirectURL.mockReturnValue('https://unpacked.chromiumapp.org/')

        await expect(signIn(KEY.uiHost)).resolves.toEqual({ status: 'failed', reason: 'unregistered-extension' })

        expect(extension.identity.launchWebAuthFlow).not.toHaveBeenCalled()
    })
})

describe('authorizedFetch', () => {
    test('sends the token without cookies and follows no redirect', async () => {
        await saveSession(KEY, session())
        mockPostHog('old-access', () => Response.json(newTokens()))

        await expect(authorizedFetch(KEY, API_URL, { method: 'GET' })).resolves.toMatchObject({ status: 'response' })

        expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error' })
        expect(requestsTo(TOKEN_URL)).toBe(0)
    })

    test.each([
        ['after a 401', HOUR_MS],
        ['before the token expires', 1000],
    ])('refreshes %s, once for all requests that wait', async (_, msUntilExpiry) => {
        await saveSession(KEY, session({ expiresAt: Date.now() + msUntilExpiry }))
        mockPostHog('new-access', () => Response.json(newTokens()))

        const results = await Promise.all([1, 2, 3].map(() => authorizedFetch(KEY, API_URL, { method: 'GET' })))

        expect(results.map(({ status }) => status)).toEqual(['response', 'response', 'response'])
        expect(requestsTo(TOKEN_URL)).toBe(1)
        await expect(getSession(KEY)).resolves.toMatchObject({ accessToken: 'new-access', refreshToken: 'new-refresh' })
    })

    test('uses the token of a refresh that finished while the request ran', async () => {
        await saveSession(KEY, session())
        mockPostHog('new-access', () => Response.json(newTokens()))
        const answer = vi.mocked(fetch).getMockImplementation()!
        vi.mocked(fetch).mockImplementationOnce(async (...args) => {
            await saveSession(KEY, session({ accessToken: 'new-access' }))
            return await answer(...args)
        })

        await expect(authorizedFetch(KEY, API_URL, { method: 'GET' })).resolves.toMatchObject({ status: 'response' })

        expect(requestsTo(TOKEN_URL)).toBe(0)
    })

    test('signs out when the new token gets a 401 too, and does not try again', async () => {
        await saveSession(KEY, session())
        mockPostHog(null, () => Response.json(newTokens()))

        await expect(authorizedFetch(KEY, API_URL, { method: 'GET' })).resolves.toEqual({ status: 'signed-out' })

        expect(requestsTo(TOKEN_URL)).toBe(1)
        expect(requestsTo(API_URL.href)).toBe(2)
        await expect(getSession(KEY)).resolves.toBeNull()
    })

    // The page that sent the request can be gone, so only this tells the panels.
    test.each<[string, string | null, () => Response, SessionKey[]]>([
        ['PostHog refuses the new token too', null, () => Response.json(newTokens()), [KEY]],
        ['PostHog refuses the refresh', null, () => Response.json({ error: 'invalid_grant' }, { status: 400 }), [KEY]],
        ['PostHog is down', null, () => new Response('', { status: 503 }), []],
        ['the new token works', 'new-access', () => Response.json(newTokens()), []],
    ])('tells the panels about an ended session when %s', async (_, validToken, answerToken, ended) => {
        const handler = vi.fn()
        const stop = onSessionEnd(handler)
        await saveSession(KEY, session())
        mockPostHog(validToken, answerToken)

        await authorizedFetch(KEY, API_URL, { method: 'GET' })
        announceSessionEnd(OTHER_KEY)

        // The channel keeps the order, so this one comes after any other.
        await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(OTHER_KEY))
        expect(handler.mock.calls.flat()).toEqual([...ended, OTHER_KEY])
        stop()
    })

    test.each<[string, () => Response, string, boolean]>([
        ['PostHog refuses it', () => Response.json({ error: 'invalid_grant' }, { status: 400 }), 'signed-out', false],
        ['it covers another project', () => Response.json(newTokens({ scoped_teams: [8] })), 'signed-out', false],
        ['PostHog is down', () => new Response('', { status: 503 }), 'unavailable', true],
        [
            'the network fails',
            () => {
                throw new TypeError('Failed to fetch')
            },
            'unavailable',
            true,
        ],
    ])('handles a refresh when %s', async (_, answerToken, status, staysSignedIn) => {
        await saveSession(KEY, session())
        mockPostHog('new-access', answerToken)

        await expect(authorizedFetch(KEY, API_URL, { method: 'GET' })).resolves.toEqual({ status })

        expect((await getSession(KEY)) !== null).toBe(staysSignedIn)
    })
})
