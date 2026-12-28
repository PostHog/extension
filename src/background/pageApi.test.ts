import { installFakeExtension } from '~/test/fakeExtension'

import { CLIENT_ID } from './oauth'
import { bindTab, handleApiRequest, resolveApiUrl, unbindTab } from './pageApi'
import { saveSession } from './sessionStore'

const UI_HOST = 'https://us.posthog.com'
// An environment and its project have different IDs, and each route takes one of them.
const PROJECT = { teamId: 2, projectId: 1 }

describe('resolveApiUrl', () => {
    test.each([
        ['GET', '/api/projects/1/actions/?limit=10'],
        ['PATCH', '/api/projects/1/actions/42/'],
        ['GET', '/api/projects/2/heatmaps/?type=click'],
        ['POST', '/api/projects/2/saved/capture/'],
    ])('allows %s %s', (method, path) => {
        expect(resolveApiUrl({ method, path }, UI_HOST, PROJECT)?.href).toBe(UI_HOST + path)
    })

    test.each([
        ['another method', 'DELETE', '/api/projects/1/actions/42/'],
        ['another project', 'GET', '/api/projects/3/actions/'],
        ['the environment ID on a project route', 'GET', '/api/projects/2/actions/'],
        ['another endpoint', 'GET', '/api/projects/1/persons/'],
        ['the user', 'GET', '/api/users/@me/'],
        ['a path that climbs to another endpoint', 'GET', '/api/projects/1/actions/../persons/'],
        ['an encoded path that climbs', 'GET', '/api/projects/1/actions/%2e%2e/persons/'],
        ['another host', 'GET', 'https://example.com/api/projects/1/actions/'],
        ['another host without a protocol', 'GET', '//example.com/api/projects/1/actions/'],
        ['another host after a backslash', 'GET', '/\\example.com/api/projects/1/actions/'],
        ['a path without a slash', 'GET', 'api/projects/1/actions/'],
        ['a path that is not a URL', 'GET', 'http://'],
    ])('refuses %s', (_, method, path) => {
        expect(resolveApiUrl({ method, path }, UI_HOST, PROJECT)).toBeNull()
    })
})

describe('handleApiRequest', () => {
    const request = { method: 'GET', path: '/api/projects/1/actions/' }
    const origin = 'https://example.com'

    beforeEach(async () => {
        installFakeExtension()
        global.fetch = vi.fn(async () => Response.json({ results: [] }))
        await saveSession(
            { uiHost: UI_HOST, teamId: PROJECT.teamId },
            { clientId: CLIENT_ID, accessToken: 'secret-access', refreshToken: 'secret-refresh', expiresAt: null }
        )
        await bindTab({ tabId: 5, origin, uiHost: UI_HOST, project: PROJECT })
    })

    test('answers with the status and the body only', async () => {
        await expect(handleApiRequest(5, origin, request)).resolves.toEqual({
            kind: 'response',
            status: 200,
            body: '{"results":[]}',
        })
    })

    test('rebuilds a form with its files', async () => {
        const body = {
            kind: 'form' as const,
            fields: [
                { name: 'width', value: '320' },
                { name: 'image', fileName: 'page.jpg', contentType: 'image/jpeg', base64: btoa('pixels') },
            ],
        }

        await handleApiRequest(5, origin, { method: 'POST', path: '/api/projects/1/uploaded_media/', body })

        const form = vi.mocked(fetch).mock.calls[0][1]?.body as FormData
        const image = form.get('image') as File
        expect(form.get('width')).toBe('320')
        expect([image.name, image.type, image.size]).toEqual(['page.jpg', 'image/jpeg', 'pixels'.length])
    })

    test.each([
        ['another tab', 6, origin],
        ['a tab that moved to another site', 5, 'https://other.example'],
    ])('refuses %s', async (_, tabId, requestOrigin) => {
        await expect(handleApiRequest(tabId, requestOrigin, request)).resolves.toEqual({ kind: 'refused' })

        expect(fetch).not.toHaveBeenCalled()
    })

    test('refuses a tab after it closed', async () => {
        await unbindTab(5)

        await expect(handleApiRequest(5, origin, request)).resolves.toEqual({ kind: 'refused' })
    })

    test('reports a request that got no answer', async () => {
        vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))

        await expect(handleApiRequest(5, origin, request)).resolves.toEqual({ kind: 'network-error' })
    })
})
