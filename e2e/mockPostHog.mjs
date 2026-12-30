import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'

export const TEAM_ID = 2
export const PROJECT_ID = 1

const JSON_HEADERS = { 'Content-Type': 'application/json' }

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('base64url')

async function readBytes(request) {
    const chunks = []
    for await (const chunk of request) {
        chunks.push(chunk)
    }
    return Buffer.concat(chunks)
}

async function readForm(request) {
    const body = await readBytes(request)
    return await new Response(body, { headers: { 'Content-Type': request.headers['content-type'] } }).formData()
}

/**
 * A local PostHog that signs in without a consent screen and answers what the panel and the page tools ask for.
 *
 * `state` changes its answers: `scopedTeams` is what a token covers, `acceptsTokens` is false after the person loses
 * access, and `consentDelayMs` is how long they look at the consent screen. Pass `tls` with a key and a certificate to serve HTTPS, and `sessionAnswers` and `apiAnswers` to answer
 * with other data.
 */
export async function startMockPostHog(
    websiteOrigin,
    { tls, sessionAnswers = sessionAnswersFor(websiteOrigin), apiAnswers = API_ANSWERS } = {}
) {
    const state = {
        scopedTeams: [TEAM_ID],
        acceptsTokens: true,
        consentDelayMs: 0,
        tokenRequests: [],
        apiRequests: [],
        savedHeatmaps: [],
        problems: [],
    }
    const codes = new Map()
    const accessTokens = new Set()
    const refreshTokens = new Set()
    let origin

    function authorize(url, response) {
        const query = Object.fromEntries(url.searchParams)
        const code = crypto.randomUUID()
        codes.set(code, query)
        const callback = new URL(query.redirect_uri)
        callback.search = new URLSearchParams({ code, state: query.state }).toString()
        setTimeout(() => response.writeHead(302, { Location: callback.toString() }).end(), state.consentDelayMs)
    }

    async function issueToken(request, response) {
        const params = Object.fromEntries(new URLSearchParams((await readBytes(request)).toString()))
        state.tokenRequests.push(params)
        if (params.client_secret || request.headers.authorization) {
            state.problems.push('The token request carries a client secret')
        }

        let valid
        if (params.grant_type === 'authorization_code') {
            const asked = codes.get(params.code)
            codes.delete(params.code)
            valid =
                asked?.client_id === params.client_id &&
                asked.redirect_uri === params.redirect_uri &&
                asked.code_challenge_method === 'S256' &&
                asked.code_challenge === sha256(params.code_verifier)
        } else {
            valid = refreshTokens.delete(params.refresh_token)
        }
        if (!valid) {
            response.writeHead(400, JSON_HEADERS).end(JSON.stringify({ error: 'invalid_grant' }))
            return
        }

        const accessToken = `access-${crypto.randomUUID()}`
        const refreshToken = `refresh-${crypto.randomUUID()}`
        accessTokens.clear()
        accessTokens.add(accessToken)
        refreshTokens.add(refreshToken)
        response.writeHead(200, JSON_HEADERS).end(
            JSON.stringify({
                access_token: accessToken,
                refresh_token: refreshToken,
                expires_in: 3600,
                token_type: 'Bearer',
                scoped_teams: state.scopedTeams,
            })
        )
    }

    async function answerApi(request, url, response) {
        const token = request.headers.authorization?.replace(/^Bearer /, '')
        state.apiRequests.push(`${request.method} ${url.pathname}`)
        if (request.headers.cookie) {
            state.problems.push(`${url.pathname} carries a cookie`)
        }
        if (!state.acceptsTokens || !accessTokens.has(token)) {
            response.writeHead(401, JSON_HEADERS).end('{"detail":"Invalid token."}')
            return
        }

        const path = url.pathname.replace(/^\/api\/projects\/\d+\//, '')
        if (path === 'saved/capture/') {
            state.savedHeatmaps.push(await readForm(request))
        }

        const body = apiAnswers[path] ?? { results: [], next: null }
        response.writeHead(200, JSON_HEADERS).end(JSON.stringify(body))
    }

    const handle = (request, response) => {
        const url = new URL(request.url, origin)
        if (url.pathname === '/oauth/authorize/') {
            authorize(url, response)
        } else if (url.pathname === '/oauth/token/') {
            void issueToken(request, response)
        } else if (sessionAnswers[url.pathname]) {
            response.writeHead(200, JSON_HEADERS).end(JSON.stringify(sessionAnswers[url.pathname]))
        } else if (url.pathname.startsWith('/api/projects/')) {
            void answerApi(request, url, response)
        } else {
            response.writeHead(404, JSON_HEADERS).end('{}')
        }
    }
    const server = tls ? https.createServer(tls, handle) : http.createServer(handle)
    await new Promise((resolve) => server.listen(0, 'localhost', resolve))
    const { port } = server.address()
    origin = `${tls ? 'https' : 'http'}://localhost:${port}`

    return { origin, port, state, expireTokens: () => accessTokens.clear(), stop: () => server.close() }
}

/** The answers that depend on the browser's PostHog session, not on a token. */
const sessionAnswersFor = (websiteOrigin) => ({
    '/api/users/@me/': {
        distinct_id: 'user-distinct-id',
        email: 'person@example.com',
        organization: {
            id: 'organization-id',
            name: 'Example Inc.',
            teams: [{ id: TEAM_ID, project_id: PROJECT_ID, name: 'Example site' }],
        },
        team: { id: TEAM_ID, project_id: PROJECT_ID, name: 'Example site' },
    },
    '/api/user/toolbar_entitlements': { entitlements: {} },
    [`/api/organizations/organization-id/projects/${PROJECT_ID}/`]: {
        app_urls: [websiteOrigin],
        data_attributes: ['data-attr'],
    },
})

const API_ANSWERS = {
    'saved/capture/': { id: 'heatmap-id', short_id: 'heatmap' },
    'actions/': {
        results: [
            {
                id: 1,
                name: 'Clicked sign up',
                steps: [{ selector: '#sign-up', url: null }],
                created_at: '2026-01-01T00:00:00Z',
            },
        ],
        next: null,
    },
    'feature_flags/my_flags': [
        {
            feature_flag: { id: 1, key: 'new-checkout', name: 'New checkout', filters: { groups: [] }, active: true },
            value: true,
        },
    ],
}
