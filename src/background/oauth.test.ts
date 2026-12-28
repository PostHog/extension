import {
    CLIENT_ID,
    TokenRequestError,
    createAuthorizationRequest,
    exchangeCode,
    readAuthorizationCode,
    refreshTokens,
    singleScopedTeam,
} from './oauth'

const UI_HOST = 'https://eu.posthog.com'
const REDIRECT_URI = 'https://extension.chromiumapp.org/'

describe('createAuthorizationRequest', () => {
    test('asks for one project with a PKCE challenge of the verifier', async () => {
        const { url, state, verifier } = await createAuthorizationRequest({ uiHost: UI_HOST, teamId: 7 }, REDIRECT_URI)

        const { origin, pathname, searchParams } = new URL(url)
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
        expect(origin + pathname).toBe('https://eu.posthog.com/oauth/authorize/')
        expect(Object.fromEntries(searchParams)).toEqual({
            response_type: 'code',
            client_id: CLIENT_ID,
            redirect_uri: REDIRECT_URI,
            scope: 'user:read action:write feature_flag:read experiment:write query:read heatmap:write element:read event_definition:write uploaded_media:write',
            state,
            code_challenge: Buffer.from(digest).toString('base64url'),
            code_challenge_method: 'S256',
            required_access_level: 'project',
            team_id: '7',
        })
    })

    test('uses a new state and verifier each time', async () => {
        const first = await createAuthorizationRequest({ uiHost: UI_HOST, teamId: 7 }, REDIRECT_URI)
        const second = await createAuthorizationRequest({ uiHost: UI_HOST, teamId: 7 }, REDIRECT_URI)

        expect(second.state).not.toBe(first.state)
        expect(second.verifier).not.toBe(first.verifier)
    })
})

describe('readAuthorizationCode', () => {
    const request = { url: '', state: 'the-state', verifier: 'the-verifier', redirectUri: REDIRECT_URI }

    test.each([
        ['a code and the state', `${REDIRECT_URI}?code=abc&state=the-state`, 'abc'],
        [
            'the issuer it started on',
            `${REDIRECT_URI}?code=abc&state=the-state&iss=https%3A%2F%2Feu.posthog.com`,
            'abc',
        ],
        ['another issuer', `${REDIRECT_URI}?code=abc&state=the-state&iss=https%3A%2F%2Fus.posthog.com`, null],
        ['an issuer that is not a URL', `${REDIRECT_URI}?code=abc&state=the-state&iss=posthog`, null],
        ['an empty issuer', `${REDIRECT_URI}?code=abc&state=the-state&iss=`, null],
        ['another state', `${REDIRECT_URI}?code=abc&state=other`, null],
        ['no state', `${REDIRECT_URI}?code=abc`, null],
        ['no code', `${REDIRECT_URI}?state=the-state`, null],
        ['an error', `${REDIRECT_URI}?code=abc&state=the-state&error=server_error`, null],
        ['another address', 'https://example.com/?code=abc&state=the-state', null],
    ])('with %s', (_, callbackUrl, expected) => {
        expect(readAuthorizationCode(callbackUrl, request, UI_HOST)).toBe(expected)
    })
})

describe('token requests', () => {
    const mockTokenResponse = (status: number, body: unknown): void => {
        global.fetch = vi.fn(async () => Response.json(body, { status }))
    }

    test('sends the code and verifier only to the host the sign-in started on, and follows no redirect', async () => {
        mockTokenResponse(200, { access_token: 'access', refresh_token: 'refresh', scoped_teams: [7] })

        await exchangeCode(UI_HOST, 'the-code', {
            url: '',
            state: 'the-state',
            verifier: 'the-verifier',
            redirectUri: REDIRECT_URI,
        })

        const [url, init] = vi.mocked(fetch).mock.calls[0]
        expect(String(url)).toBe('https://eu.posthog.com/oauth/token/')
        expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit' })
        expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
            grant_type: 'authorization_code',
            client_id: CLIENT_ID,
            code: 'the-code',
            redirect_uri: REDIRECT_URI,
            code_verifier: 'the-verifier',
        })
    })

    test('reads the lifetime of the token from the response', async () => {
        vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
        try {
            mockTokenResponse(200, { access_token: 'access', expires_in: 604800, scoped_teams: [7] })

            const tokens = await refreshTokens(UI_HOST, 'refresh')

            expect(tokens.expiresAt).toBe(1_000_000 + 604800 * 1000)
        } finally {
            vi.useRealTimers()
        }
    })

    test.each([
        ['an error', 400, { error: 'invalid_grant' }],
        ['no access token', 200, { refresh_token: 'refresh' }],
        ['something else than an object', 200, 'ok'],
    ])('rejects %s', async (_, status, body) => {
        mockTokenResponse(status, body)

        await expect(refreshTokens(UI_HOST, 'refresh')).rejects.toEqual(new TokenRequestError(status))
    })

    test.each([
        ['one project', [7], 7],
        ['no project', [], null],
        ['two projects', [7, 8], null],
        ['a project ID that is not a number', [7, 'x'], null],
        ['nothing', undefined, null],
    ])('finds the project when the token covers %s', async (_, scopedTeams, expected) => {
        mockTokenResponse(200, { access_token: 'access', scoped_teams: scopedTeams })

        expect(singleScopedTeam(await refreshTokens(UI_HOST, 'refresh'))).toBe(expected)
    })
})
