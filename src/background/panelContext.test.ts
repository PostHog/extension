import { FakeExtension, installFakeExtension } from '~/test/fakeExtension'

import { getCurrentProject, setCurrentProject } from './connectedProjects'
import { CLIENT_ID } from './oauth'
import { connectProject, loadPanelContext } from './panelContext'
import { getSession, saveSession } from './sessionStore'

const KEY = { uiHost: 'https://us.posthog.com', teamId: 7 }
const OTHER_KEY = { ...KEY, teamId: 8 }
const SESSION = { clientId: CLIENT_ID, accessToken: 'access', refreshToken: 'refresh', expiresAt: null }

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
        await saveSession(KEY, SESSION)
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
            projects: [{ teamId: 7, name: 'Example site' }],
        })

        const [url, init] = vi.mocked(fetch).mock.calls[0]
        expect(String(url)).toBe('https://us.posthog.com/api/projects/7/extension/context/')
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access')
        expect(init?.credentials).toBe('omit')
    })

    test('makes no request without a connected project on the host', async () => {
        await saveSession({ ...KEY, uiHost: 'https://eu.posthog.com' }, SESSION)
        global.fetch = vi.fn()

        await expect(loadPanelContext(KEY.uiHost)).resolves.toEqual({ status: 'not-connected', projects: [] })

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
        await saveSession(KEY, SESSION)
        global.fetch = vi.fn(async (url) =>
            String(url).endsWith('/oauth/token/')
                ? Response.json({ error: 'invalid_grant' }, { status: 400 })
                : answer()
        )

        await expect(loadPanelContext(KEY.uiHost)).resolves.toMatchObject({ status })
    })
})

describe('connectProject', () => {
    function answerSignIn(contextStatus: number): void {
        extension.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => {
            const state = new URL(url).searchParams.get('state')
            return `${extension.identity.getRedirectURL()}?code=the-code&state=${state}`
        })
        global.fetch = vi.fn(async (url) =>
            String(url).endsWith('/oauth/token/')
                ? Response.json({ access_token: 'new', refresh_token: null, expires_in: 3600, scoped_teams: [8] })
                : Response.json(CONTEXT, { status: contextStatus })
        )
    }

    beforeEach(async () => {
        await saveSession(KEY, SESSION)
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
