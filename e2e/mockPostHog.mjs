import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'

export const TEAM_ID = 2
export const PROJECT_ID = 1
export const OTHER_TEAM_ID = 4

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
 * `state` changes its answers: `scopedTeams` is what the next sign-in covers, `acceptsTokens` is false after the person
 * loses access, `deniedPath` is an API path they may not use, `hasContext` is false for a PostHog version that is too old for the extension, and `consentDelayMs` is
 * how long they look at the consent screen. Pass `tls` with a key and a certificate to serve HTTPS, and `context` and
 * `apiAnswers` to answer with other data.
 */
export async function startMockPostHog(
    websiteOrigin,
    { tls, context = contextFor(websiteOrigin), apiAnswers = API_ANSWERS } = {}
) {
    const state = {
        scopedTeams: [TEAM_ID],
        acceptsTokens: true,
        deniedPath: null,
        hasContext: true,
        consentDelayMs: 0,
        authorizeRequests: [],
        tokenRequests: [],
        revokedTokens: [],
        apiRequests: [],
        savedHeatmaps: [],
        problems: [],
    }
    const codes = new Map()
    // The projects each token covers.
    const accessTokens = new Map()
    const refreshTokens = new Map()

    function authorize(url, response) {
        const query = Object.fromEntries(url.searchParams)
        state.authorizeRequests.push(query)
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
        let teams = state.scopedTeams
        if (params.grant_type === 'authorization_code') {
            const asked = codes.get(params.code)
            codes.delete(params.code)
            valid =
                asked?.client_id === params.client_id &&
                asked.redirect_uri === params.redirect_uri &&
                asked.code_challenge_method === 'S256' &&
                asked.code_challenge === sha256(params.code_verifier)
        } else {
            teams = refreshTokens.get(params.refresh_token)
            valid = refreshTokens.delete(params.refresh_token)
        }

        if (!valid) {
            response.writeHead(400, JSON_HEADERS).end(JSON.stringify({ error: 'invalid_grant' }))
            return
        }

        const accessToken = `access-${crypto.randomUUID()}`
        const refreshToken = `refresh-${crypto.randomUUID()}`
        accessTokens.set(accessToken, teams)
        refreshTokens.set(refreshToken, teams)
        response.writeHead(200, JSON_HEADERS).end(
            JSON.stringify({
                access_token: accessToken,
                refresh_token: refreshToken,
                expires_in: 3600,
                token_type: 'Bearer',
                scoped_teams: teams,
            })
        )
    }

    async function revokeToken(request, response) {
        const { token } = Object.fromEntries(new URLSearchParams((await readBytes(request)).toString()))
        state.revokedTokens.push(token)
        refreshTokens.delete(token)
        response.writeHead(200).end()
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

        const [, id, path] = url.pathname.match(/^\/api\/projects\/(\d+)\/(.*)$/)
        if (path === 'extension/context/') {
            answerContext(Number(id), accessTokens.get(token), response)
            return
        }

        if (path === state.deniedPath) {
            response.writeHead(403, JSON_HEADERS).end('{"detail":"You do not have access."}')
            return
        }

        if (path === 'saved/capture/') {
            state.savedHeatmaps.push(await readForm(request))
        }

        const body = apiAnswers[path] ?? { results: [], next: null }
        response.writeHead(200, JSON_HEADERS).end(JSON.stringify(body))
    }

    function answerContext(teamId, teams, response) {
        if (!teams.includes(teamId)) {
            response.writeHead(403, JSON_HEADERS).end('{}')
        } else if (state.hasContext) {
            const name = teamId === TEAM_ID ? context.project.name : `Project ${teamId}`
            const project = { ...context.project, name }
            response.writeHead(200, JSON_HEADERS).end(JSON.stringify({ ...context, project }))
        } else {
            response.writeHead(404, JSON_HEADERS).end('{"detail":"Not found."}')
        }
    }

    const handle = (request, response) => {
        const url = new URL(request.url, origin)
        if (url.pathname === '/oauth/authorize/') {
            authorize(url, response)
        } else if (url.pathname === '/oauth/token/') {
            void issueToken(request, response)
        } else if (url.pathname === '/oauth/revoke/') {
            void revokeToken(request, response)
        } else if (url.pathname === '/signed-in') {
            // The page where a sign-in ends in Safari. The other browsers have an address of their own for that.
            response.end('You can close this window.')
        } else if (url.pathname.startsWith('/api/projects/')) {
            void answerApi(request, url, response)
        } else {
            state.problems.push(`Unexpected request: ${request.method} ${url.pathname}`)
            response.writeHead(404, JSON_HEADERS).end('{}')
        }
    }

    const server = tls ? https.createServer(tls, handle) : http.createServer(handle)
    await new Promise((resolve) => server.listen(0, 'localhost', resolve))
    const { port } = server.address()
    const origin = `${tls ? 'https' : 'http'}://localhost:${port}`

    return { origin, port, state, expireTokens: () => accessTokens.clear(), stop: () => server.close() }
}

/** What PostHog says about the connected project. */
const contextFor = (websiteOrigin) => ({
    user: { distinct_id: 'user-distinct-id' },
    organization: { id: '00000000-0000-4000-8000-000000000001', name: 'Example Inc.' },
    project: { id: PROJECT_ID, name: 'Example site' },
    authorized_urls: [websiteOrigin, 'https://*example.org'],
    data_attributes: ['data-attr'],
    entitlements: { toolbar_heatmaps: true },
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
