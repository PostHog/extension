import { asRecord } from '~/lib/utils/records'

/** The extension's public OAuth client. PostHog reads its name, logo and redirect URL from this document. */
export const CLIENT_ID = __POSTHOG_EXTENSION_CLIENT_ID__

/** `:write` includes `:read`. */
const SCOPES = [
    'user:read',
    'action:write',
    'feature_flag:read',
    'experiment:write',
    'query:read',
    'heatmap:write',
    'element:read',
    'event_definition:write',
    'uploaded_media:write',
]

const TOKEN_REQUEST_TIMEOUT_MS = 30_000
const VERIFIER_BYTES = 48
const STATE_BYTES = 32

export interface IssuedTokens {
    accessToken: string
    refreshToken: string | null
    /** Milliseconds since the epoch. Null when PostHog does not say. */
    expiresAt: number | null
    /** The projects the token covers. Null when the response leaves them out. */
    scopedTeams: number[] | null
}

/** PostHog answered the token request with an error, or with something that is not a token response. */
export class TokenRequestError extends Error {
    constructor(readonly status: number) {
        super(`The token request failed with status ${status}`)
    }
}

function base64Url(bytes: Uint8Array): string {
    return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '')
}

function randomString(byteCount: number): string {
    return base64Url(crypto.getRandomValues(new Uint8Array(byteCount)))
}

export interface AuthorizationRequest {
    url: string
    state: string
    verifier: string
    redirectUri: string
}

export async function createAuthorizationRequest(uiHost: string, redirectUri: string): Promise<AuthorizationRequest> {
    const state = randomString(STATE_BYTES)
    const verifier = randomString(VERIFIER_BYTES)
    const challenge = base64Url(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    )

    const url = new URL('/oauth/authorize/', uiHost)
    url.search = new URLSearchParams({
        response_type: 'code',
        client_id: CLIENT_ID,
        redirect_uri: redirectUri,
        scope: SCOPES.join(' '),
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        required_access_level: 'project',
    }).toString()

    return { url: url.toString(), state, verifier, redirectUri }
}

/** Whether PostHog redirected to this URL to answer this request. */
export function isCallbackFor(url: string, { redirectUri, state }: AuthorizationRequest): boolean {
    const { origin, pathname, searchParams } = new URL(url)
    return origin + pathname === redirectUri && searchParams.get('state') === state
}

/** Returns the code, or null when the callback does not answer this request. */
export function readAuthorizationCode(
    callbackUrl: string,
    request: AuthorizationRequest,
    uiHost: string
): string | null {
    if (!isCallbackFor(callbackUrl, request)) {
        return null
    }

    const callback = new URL(callbackUrl)

    if (!isIssuerAccepted(callback.searchParams.get('iss'), uiHost) || callback.searchParams.has('error')) {
        return null
    }

    return callback.searchParams.get('code') || null
}

/** PostHog may leave the issuer out. When it names one, it must be the host the sign-in started on. */
function isIssuerAccepted(issuer: string | null, uiHost: string): boolean {
    if (issuer === null) {
        return true
    }

    try {
        return new URL(issuer).origin === new URL(uiHost).origin
    } catch {
        return false
    }
}

export async function exchangeCode(
    uiHost: string,
    code: string,
    { verifier, redirectUri }: AuthorizationRequest
): Promise<IssuedTokens> {
    return await requestTokens(uiHost, {
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
    })
}

export async function refreshTokens(uiHost: string, refreshToken: string): Promise<IssuedTokens> {
    return await requestTokens(uiHost, {
        grant_type: 'refresh_token',
        client_id: CLIENT_ID,
        refresh_token: refreshToken,
    })
}

/** PostHog revokes the access tokens of a refresh token with it. */
export async function revokeToken(uiHost: string, token: string): Promise<void> {
    await post(uiHost, '/oauth/revoke/', { client_id: CLIENT_ID, token })
}

async function post(uiHost: string, path: string, params: Record<string, string>): Promise<Response> {
    return await fetch(new URL(path, uiHost), {
        method: 'POST',
        // A redirect would send the code or the token to a host that did not issue it.
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params).toString(),
        signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
    })
}

async function requestTokens(uiHost: string, params: Record<string, string>): Promise<IssuedTokens> {
    const response = await post(uiHost, '/oauth/token/', params)
    const data: unknown = await response.json().catch(() => null)
    const tokens = response.ok ? parseTokenResponse(data) : null
    if (!tokens) {
        throw new TokenRequestError(response.status)
    }

    return tokens
}

function parseTokenResponse(data: unknown): IssuedTokens | null {
    const { access_token, refresh_token, expires_in, scoped_teams } = asRecord(data)
    if (typeof access_token !== 'string' || !access_token) {
        return null
    }

    return {
        accessToken: access_token,
        refreshToken: typeof refresh_token === 'string' && refresh_token ? refresh_token : null,
        expiresAt: typeof expires_in === 'number' ? Date.now() + expires_in * 1000 : null,
        scopedTeams:
            Array.isArray(scoped_teams) && scoped_teams.every((id) => Number.isSafeInteger(id)) ? scoped_teams : null,
    }
}

/** Returns the only project the token covers, or null when it covers none or several. */
export function singleScopedTeam({ scopedTeams }: IssuedTokens): number | null {
    return scopedTeams?.length === 1 ? scopedTeams[0] : null
}
