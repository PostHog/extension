import type { ToolbarProject } from '~/lib/toolbar/toolbarProject'
import type { ToolbarEntitlements } from '~/types'

// Messages to the background service worker, which holds the OAuth tokens and makes every request that needs one.
// No message or answer carries a token.

export const WAKE_MESSAGE = 'posthog-extension:wake'
export const CONNECT_MESSAGE = 'posthog-extension:connect'
/** From the background to every panel. */
export const SIGN_IN_FINISHED_MESSAGE = 'posthog-extension:sign-in-finished'
export const PANEL_CONTEXT_MESSAGE = 'posthog-extension:panel-context'
export const SELECT_PROJECT_MESSAGE = 'posthog-extension:select-project'
export const DISCONNECT_PROJECT_MESSAGE = 'posthog-extension:disconnect-project'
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
    /** Starts the background script. */
    | { type: typeof WAKE_MESSAGE }
    | { type: typeof CONNECT_MESSAGE; uiHost: string }
    | { type: typeof PANEL_CONTEXT_MESSAGE; uiHost: string }
    /** Shows another project that the person already connected. */
    | { type: typeof SELECT_PROJECT_MESSAGE; key: SessionKey }
    | { type: typeof DISCONNECT_PROJECT_MESSAGE; key: SessionKey }
    | { type: typeof BIND_TAB_MESSAGE; binding: TabBinding }

/** A project with a session. Its name is null until the panel has shown it once. */
export interface ConnectedProject {
    teamId: number
    name: string | null
}

/** What the panel needs to know about the project it shows. */
export interface PanelContext {
    distinctId: string | null
    project: ToolbarProject & { name: string }
    authorizedUrls: string[]
    dataAttributes: string[]
    entitlements: ToolbarEntitlements
}

export type PanelContextResult =
    | { status: 'connected'; context: PanelContext }
    | { status: 'not-connected' }
    /** This PostHog version is too old for the extension. */
    | { status: 'unsupported' }
    /** PostHog refuses the extension in this project. */
    | { status: 'denied' }
    | { status: 'error' }

export type PanelContextResponse = PanelContextResult & {
    /** The project the answer is about, or null when the person has to connect. */
    currentTeamId: number | null
    projects: ConnectedProject[]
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
    /** The person has no access to the extension in the project they chose. */
    | 'no-access'
    /** PostHog redirects to the published extension only, and this copy has another ID. */
    | 'unregistered-extension'

export type SignInFinished = { status: 'signed-in' } | { status: 'failed'; reason: SignInFailure }

/** `waiting` means that `SignInFinishedMessage` brings the result. Only Safari needs it. */
export type SignInResponse = SignInFinished | { status: 'waiting' }

export interface SignInFinishedMessage {
    type: typeof SIGN_IN_FINISHED_MESSAGE
    response: SignInFinished
}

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
