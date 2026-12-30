import { delay } from '~/lib/utils/async'
import { FakeExtension, installFakeExtension } from '~/test/fakeExtension'

import { getCurrentProject, setCurrentProject } from './connectedProjects'
import { connectProject, disconnectProject, loadPanelContext } from './panelContext'
import { getSession, saveSession } from './sessionStore'
import { approvedRedirect, testSession } from './testSessions'

const KEY = { uiHost: 'https://us.posthog.com', teamId: 7 }
const OTHER_KEY = { ...KEY, teamId: 8 }

const CONTEXT = {
    user: { distinct_id: 'person' },
    organization: { id: 'organization', name: 'Example Inc.' },
    project: { id: 3, name: 'Example site' },
    authorized_urls: ['https://example.com'],
    data_attributes: ['data-attr'],
    entitlements: { toolbar_heatmaps: true },
}

let extension: FakeExtension

beforeEach(() => {
    extension = installFakeExtension()
})

describe('loadPanelContext', () => {
    test('asks for the current project with its token, and answers without the token', async () => {
        await saveSession(KEY, testSession())
        await setCurrentProject(KEY)
        global.fetch = vi.fn(async () => Response.json(CONTEXT))

        await expect(loadPanelContext(KEY.uiHost)).resolves.toEqual({
            status: 'connected',
            context: {
                distinctId: 'person',
                project: { teamId: 7, projectId: 3, name: 'Example site' },
                authorizedUrls: ['https://example.com'],
                dataAttributes: ['data-attr'],
                entitlements: { toolbar_heatmaps: true },
            },
            currentTeamId: 7,
            projects: [{ teamId: 7, name: 'Example site' }],
        })

        const [url, init] = vi.mocked(fetch).mock.calls[0]
        expect(String(url)).toBe('https://us.posthog.com/api/projects/7/extension/context/')
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access')
        expect(init?.credentials).toBe('omit')
    })

    test('makes no request without a connected project on the host', async () => {
        await saveSession({ ...KEY, uiHost: 'https://eu.posthog.com' }, testSession())
        global.fetch = vi.fn()

        await expect(loadPanelContext(KEY.uiHost)).resolves.toEqual({
            status: 'not-connected',
            currentTeamId: null,
            projects: [],
        })

        expect(fetch).not.toHaveBeenCalled()
    })

    test.each<[string, () => Response, string]>([
        ['a revoked token', () => new Response('{}', { status: 401 }), 'not-connected'],
        ['a PostHog version without the endpoint', () => new Response('{}', { status: 404 }), 'unsupported'],
        ['a refused project', () => new Response('{}', { status: 403 }), 'denied'],
        ['a server error', () => new Response('{}', { status: 500 }), 'error'],
        ['an answer it does not know', () => Response.json({ ...CONTEXT, authorized_urls: null }), 'error'],
        ['an answer that is not JSON', () => new Response('<!doctype html>'), 'error'],
    ])('explains %s', async (_, answer, status) => {
        await saveSession(KEY, testSession())
        await setCurrentProject(KEY)
        global.fetch = vi.fn(async (url) =>
            String(url).endsWith('/oauth/token/')
                ? Response.json({ error: 'invalid_grant' }, { status: 400 })
                : answer()
        )

        await expect(loadPanelContext(KEY.uiHost)).resolves.toMatchObject({ status })
    })
})

describe('a slow PostHog', () => {
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    test('gets the full time for the project after a refresh that took long', async () => {
        await saveSession(KEY, testSession({ expiresAt: Date.now() }))
        await setCurrentProject(KEY)
        global.fetch = vi.fn(async (url, init) => {
            const isRefresh = String(url).endsWith('/oauth/token/')
            await new Promise((resolve) => setTimeout(resolve, isRefresh ? 8000 : 1000))
            init?.signal?.throwIfAborted()

            return isRefresh
                ? Response.json({ access_token: 'new', refresh_token: 'new', expires_in: 3600, scoped_teams: [7] })
                : Response.json(CONTEXT)
        })

        vi.useFakeTimers()
        // The real one ignores fake timers.
        vi.spyOn(AbortSignal, 'timeout').mockImplementation((delayMs) => {
            const controller = new AbortController()
            setTimeout(() => controller.abort(), delayMs)
            return controller.signal
        })
        const loading = loadPanelContext(KEY.uiHost)
        await vi.advanceTimersByTimeAsync(10_000)

        await expect(loading).resolves.toMatchObject({ status: 'connected' })
    })
})

describe('disconnectProject', () => {
    test('revokes the tokens in PostHog, and forgets only this project', async () => {
        await saveSession(KEY, testSession())
        await saveSession(OTHER_KEY, testSession())
        await setCurrentProject(KEY)
        global.fetch = vi.fn(async () => new Response(''))

        await disconnectProject(KEY)

        const [[url, init]] = vi.mocked(fetch).mock.calls
        expect(String(url)).toBe('https://us.posthog.com/oauth/revoke/')
        expect(new URLSearchParams(String(init?.body)).get('token')).toBe('refresh')
        await expect(loadPanelContext(KEY.uiHost)).resolves.toEqual({
            status: 'not-connected',
            currentTeamId: null,
            projects: [{ teamId: 8, name: null }],
        })
    })

    test('deletes the tokens when PostHog does not answer', async () => {
        await saveSession(KEY, testSession())
        global.fetch = vi.fn(async () => await Promise.reject(new TypeError('Failed to fetch')))

        await disconnectProject(KEY)

        await expect(getSession(KEY)).resolves.toBeNull()
    })

    test('revokes the tokens of a refresh that still runs', async () => {
        await saveSession(KEY, testSession({ expiresAt: Date.now() }))
        await setCurrentProject(KEY)
        let finishRefresh: (tokens: Response) => void = () => undefined
        global.fetch = vi.fn(async (url) =>
            String(url).endsWith('/oauth/token/')
                ? await new Promise<Response>((resolve) => (finishRefresh = resolve))
                : Response.json(CONTEXT)
        )
        const loading = loadPanelContext(KEY.uiHost)
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled())

        const disconnecting = disconnectProject(KEY)
        // Long enough for the tokens to go if nothing waited for the refresh.
        await delay(50)
        finishRefresh(
            Response.json({ access_token: 'new', refresh_token: 'newer', expires_in: 3600, scoped_teams: [7] })
        )
        await Promise.all([loading, disconnecting])

        const revoked = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/oauth/revoke/'))
        expect(new URLSearchParams(String(revoked?.[1]?.body)).get('token')).toBe('newer')
        await expect(getSession(KEY)).resolves.toBeNull()
    })
})

describe('connectProject', () => {
    function answerSignIn(contextStatus: number): void {
        extension.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => approvedRedirect(extension, url))
        global.fetch = vi.fn(async (url) =>
            String(url).endsWith('/oauth/token/')
                ? Response.json({ access_token: 'new', refresh_token: null, expires_in: 3600, scoped_teams: [8] })
                : Response.json(CONTEXT, { status: contextStatus })
        )
    }

    beforeEach(async () => {
        await saveSession(KEY, testSession())
        await setCurrentProject(KEY)
    })

    test('shows the project the person picked, and keeps the others connected', async () => {
        answerSignIn(200)

        await expect(connectProject(KEY.uiHost)).resolves.toEqual({ status: 'signed-in' })

        await expect(getCurrentProject(KEY.uiHost)).resolves.toEqual(OTHER_KEY)
        await expect(getSession(KEY)).resolves.not.toBeNull()
    })

    test('keeps the current project when the person has no access in the one they picked', async () => {
        answerSignIn(401)

        await expect(connectProject(KEY.uiHost)).resolves.toEqual({ status: 'failed', reason: 'no-access' })

        await expect(getCurrentProject(KEY.uiHost)).resolves.toEqual(KEY)
        await expect(getSession(OTHER_KEY)).resolves.toBeNull()
    })
})
