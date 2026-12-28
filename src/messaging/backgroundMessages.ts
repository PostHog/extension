import type { ToolbarProject } from '~/lib/toolbar/toolbarProject'

// Messages to the background service worker, which holds the OAuth tokens and makes every request that needs one.
// No message or answer carries a token.

export const SESSION_STATUS_MESSAGE = 'posthog-extension:session-status'
export const SIGN_IN_MESSAGE = 'posthog-extension:sign-in'
export const SIGN_OUT_MESSAGE = 'posthog-extension:sign-out'
export const BIND_TAB_MESSAGE = 'posthog-extension:bind-tab'
export const API_REQUEST_MESSAGE = 'posthog-extension:api-request'

/** One sign-in. Each PostHog host and project has its own. */
export interface SessionKey {
    uiHost: string
    teamId: number
}

/** The session the page tools in a tab may use, and the site they run on. */
export interface TabBinding {
    tabId: number
    origin: string
    uiHost: string
    project: ToolbarProject
}

export type PanelMessage =
    | { type: typeof SESSION_STATUS_MESSAGE; key: SessionKey }
    | { type: typeof SIGN_IN_MESSAGE; key: SessionKey }
    | { type: typeof SIGN_OUT_MESSAGE; key: SessionKey }
    | { type: typeof BIND_TAB_MESSAGE; binding: TabBinding }

export interface SessionStatusResponse {
    signedIn: boolean
}

export type SignInFailure =
    /** The person closed the window or refused access. */
    | 'cancelled'
    /** PostHog's sign-in page did not load. */
    | 'page-unavailable'
    /** PostHog answered with an error, or with an answer this sign-in did not ask for. */
    | 'rejected'
    /** The token covers no project or more than one. */
    | 'not-one-project'
    /** The person chose another project than the one the panel shows. That project is signed in now. */
    | 'other-project'
    /** PostHog redirects to the published extension only, and this copy has another ID. */
    | 'unregistered-extension'

export type SignInResponse = { status: 'signed-in' } | { status: 'failed'; reason: SignInFailure }

/** Chrome serializes extension messages as JSON, so files travel as base64. */
export type FormField =
    | { name: string; value: string }
    | { name: string; fileName: string; contentType: string; base64: string }

export type ApiRequestBody = { kind: 'json'; json: string } | { kind: 'form'; fields: FormField[] }

export interface ApiRequest {
    method: string
    /** A path with its query string. The worker adds the host. */
    path: string
    body?: ApiRequestBody
}

export interface ApiRequestMessage {
    type: typeof API_REQUEST_MESSAGE
    request: ApiRequest
}

export type ApiResponse =
    | { kind: 'response'; status: number; body: string }
    /** The request never got an answer. */
    | { kind: 'network-error' }
    /** The tab has no session for this request, or the request is not one the page tools make. */
    | { kind: 'refused' }
    /** PostHog no longer accepts the session, so the person must sign in again. */
    | { kind: 'signed-out' }
