import { encodeParams } from 'kea-router'

import { toast } from '@posthog/quill'

import type { ElementsEventType } from '~/tools/elements/types'
import type { WebExperiment } from '~/tools/experiments/types'
import type { ActionType, CombinedFeatureFlagAndValueType, EventDefinition, PaginatedResponse } from '~/types'

import { toolbarApiPath, toolbarFetch } from './toolbarFetch'
import { toolbarLogger } from './toolbarLogger'
import type { ToolbarRouteScope } from './toolbarProject'

/**
 * How the page tools call the PostHog API. Each resource method takes its arguments and returns a `ToolbarApiResult`:
 *
 *   - It never throws, so a listener needs no `try` and leaks no unhandled rejection.
 *   - It logs a failed request but doesn't report it to error tracking. A lost session, a rejected form and a page that
 *     goes offline are expected outcomes, not bugs.
 *   - Toasts are opt-in, so loaders stay quiet while a write that the person started can show a message.
 *
 * Every new route also needs an entry in the background worker's allowlist (`background/pageApi.ts`).
 */

export type ToolbarApiMethod = 'GET' | 'POST' | 'PATCH'

export interface ToolbarApiErrorInfo {
    /** HTTP status, or 0 for a network-level failure that never reached the server. */
    status: number
    /** Best human-readable message extracted from the response body, or a fallback. */
    detail: string
    /** Parsed JSON body, when there was one. */
    body: unknown
    /** 401/403 - the session is missing, expired, or lacks access. Handled by the auth flow. */
    isAuthError: boolean
    /** The request never completed (CORS, offline, aborted, page fetch wrapper threw). */
    isNetworkError: boolean
}

export type ToolbarApiResult<T> =
    | { ok: true; status: number; data: T }
    | { ok: false; status: number; data: null; error: ToolbarApiErrorInfo }

export interface ToolbarApiOptions {
    /**
     * Identifies the call site in logs, telemetry, and error tracking, e.g. `'load_actions'`.
     * Use a short snake_case string.
     */
    context: string
    /**
     * Surface a `toast.error` when the request fails. Pass `true` to show the
     * extracted error detail, or a string to use as the fallback message when the
     * response carries no specific detail. Defaults to `false` (silent - the failure
     * is still logged and, when unexpected, reported). Prefer `false` for background
     * loaders and a string for user-initiated writes.
     */
    toastOnError?: boolean | string
    /**
     * Passed through to `toolbarFetch`. Use `'use-as-provided'` for pagination URLs that
     * come from a response body. Defaults
     * to `'full'`.
     */
    urlConstruction?: 'full' | 'use-as-provided'
}

/** Pull a human-readable message out of a (possibly DRF) error body. */
function extractErrorDetail(body: unknown, status: number, fallback: string): string {
    if (status === 401) {
        return 'Your session ended. Connect to this project again.'
    }

    if (status === 403) {
        return "You don't have access to do this in PostHog. Ask a project admin for access."
    }

    if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>
        if (typeof obj.detail === 'string' && obj.detail) {
            return obj.detail
        }

        // Surface DRF field-level errors: { name: ["..."], questions: [...] }.
        const fieldMessages: string[] = []
        for (const [key, value] of Object.entries(obj)) {
            if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
                fieldMessages.push(`${key}: ${value[0]}`)
            } else if (typeof value === 'string') {
                fieldMessages.push(`${key}: ${value}`)
            }
        }

        if (fieldMessages.length > 0) {
            return fieldMessages.join('; ')
        }
    }

    return fallback
}

function pathnameForLog(url: string): string {
    try {
        // url may be a path ("/api/…") or an absolute pagination URL - both parse against a base.
        return new URL(url, 'http://x').pathname
    } catch {
        return url
    }
}

function emitToast(toastOnError: boolean | string, error: ToolbarApiErrorInfo): void {
    if (!toastOnError) {
        return
    }

    const fallback = typeof toastOnError === 'string' ? toastOnError : error.detail
    toast.error({ title: extractErrorDetail(error.body, error.status, fallback) })
}

/** A path under the project the toolbar's token is scoped to. `request` resolves it when the request runs. */
interface ScopedRoute {
    scope: ToolbarRouteScope
    path: string
}

type ToolbarRoute = string | ScopedRoute

const projectRoute = (path: string): ScopedRoute => ({ scope: 'project', path })
const teamRoute = (path: string): ScopedRoute => ({ scope: 'team', path })

async function request<T>(
    method: ToolbarApiMethod,
    route: ToolbarRoute,
    payload: Record<string, any> | FormData | undefined,
    options: ToolbarApiOptions
): Promise<ToolbarApiResult<T>> {
    const { context, toastOnError = false, urlConstruction = 'full' } = options
    const url = typeof route === 'string' ? route : toolbarApiPath(route.scope, route.path)
    if (url === null) {
        // No session, so no project to build the path from. Answer as toolbarFetch does without an access token.
        const error: ToolbarApiErrorInfo = {
            status: 401,
            detail: extractErrorDetail(null, 401, 'Request failed'),
            body: null,
            isAuthError: true,
            isNetworkError: false,
        }
        return { ok: false, status: 401, data: null, error }
    }

    const pathname = pathnameForLog(url)

    let response: Response
    try {
        response = await toolbarFetch(url, method, payload, urlConstruction)
    } catch {
        const error: ToolbarApiErrorInfo = {
            status: 0,
            detail: 'Network error',
            body: null,
            isAuthError: false,
            isNetworkError: true,
        }
        toolbarLogger.error('api', `Request failed (network): ${context}`, { context, method, pathname })
        emitToast(toastOnError, error)
        return { ok: false, status: 0, data: null, error }
    }

    const status = response.status

    if (response.ok) {
        try {
            const data = (await response.json()) as T
            return { ok: true, status, data }
        } catch {
            const error: ToolbarApiErrorInfo = {
                status,
                detail: 'The server returned a malformed response.',
                body: null,
                isAuthError: false,
                isNetworkError: false,
            }
            toolbarLogger.error('api', `Response was not valid JSON: ${context}`, { context, method, pathname, status })
            emitToast(toastOnError, error)
            return { ok: false, status, data: null, error }
        }
    }

    const body = await response.json().catch(() => null)
    const isAuthError = status === 401 || status === 403
    const isServerError = status >= 500
    const error: ToolbarApiErrorInfo = {
        status,
        detail: extractErrorDetail(body, status, 'Request failed'),
        body,
        isAuthError,
        isNetworkError: false,
    }

    // Any HTTP failure is an expected outcome of talking to the API (stale session,
    // validation, backend incident) - log it, never report it to error tracking.
    if (isServerError) {
        toolbarLogger.error('api', `Request failed (server): ${context}`, { context, method, pathname, status })
    } else {
        toolbarLogger.warn('api', `Request failed: ${context}`, { context, method, pathname, status })
    }

    emitToast(toastOnError, error)
    return { ok: false, status, data: null, error }
}

function apiGet<T = unknown>(route: ToolbarRoute, options: ToolbarApiOptions): Promise<ToolbarApiResult<T>> {
    return request<T>('GET', route, undefined, options)
}

function apiPost<T = unknown>(
    route: ToolbarRoute,
    payload: Record<string, any> | FormData | undefined,
    options: ToolbarApiOptions
): Promise<ToolbarApiResult<T>> {
    return request<T>('POST', route, payload, options)
}

function apiPatch<T = unknown>(
    route: ToolbarRoute,
    payload: Record<string, any> | FormData | undefined,
    options: ToolbarApiOptions
): Promise<ToolbarApiResult<T>> {
    return request<T>('PATCH', route, payload, options)
}

export const toolbarApi = {
    actions: {
        list: (options: ToolbarApiOptions): Promise<ToolbarApiResult<{ results: ActionType[] }>> =>
            apiGet(projectRoute(`actions/`), options),
        create: (payload: Record<string, any>, options: ToolbarApiOptions): Promise<ToolbarApiResult<ActionType>> =>
            apiPost(projectRoute(`actions/`), payload, options),
        update: (
            id: number | string,
            payload: Record<string, any>,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<ActionType>> => apiPatch(projectRoute(`actions/${id}/`), payload, options),
    },

    webExperiments: {
        list: (options: ToolbarApiOptions): Promise<ToolbarApiResult<{ results: WebExperiment[] }>> =>
            apiGet(projectRoute(`web_experiments/`), options),
        create: (payload: Record<string, any>, options: ToolbarApiOptions): Promise<ToolbarApiResult<WebExperiment>> =>
            apiPost(projectRoute(`web_experiments/`), payload, options),
        update: (
            id: number | string,
            payload: Record<string, any>,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<WebExperiment>> =>
            apiPatch(projectRoute(`web_experiments/${id}/`), payload, options),
    },

    featureFlags: {
        myFlags: (
            params: Record<string, any>,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<CombinedFeatureFlagAndValueType[]>> =>
            apiGet(projectRoute(`feature_flags/my_flags${encodeParams(params, '?')}`), options),
        evaluationReasons: <T = unknown>(
            distinctId: string,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<T>> =>
            apiGet<T>(
                projectRoute(`feature_flags/evaluation_reasons${encodeParams({ distinct_id: distinctId }, '?')}`),
                options
            ),
    },

    webVitals: {
        get: <T = unknown>(params: { pathname: string }, options: ToolbarApiOptions): Promise<ToolbarApiResult<T>> =>
            apiGet<T>(teamRoute(`web_vitals${encodeParams(params, '?')}`), options),
    },

    eventDefinitions: {
        search: (
            query: string,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<{ results?: EventDefinition[] }>> =>
            apiGet(
                projectRoute(
                    `event_definitions/${encodeParams({ search: query, limit: 20, event_type: 'event_custom' }, '?')}`
                ),
                options
            ),
    },

    objectMediaPreviews: {
        create: (payload: Record<string, any>, options: ToolbarApiOptions): Promise<ToolbarApiResult<unknown>> =>
            apiPost(projectRoute(`object_media_previews/`), payload, options),
    },

    savedHeatmaps: {
        capture: (
            formData: FormData,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<{ id: string; short_id: string }>> =>
            apiPost(teamRoute('saved/capture/'), formData, options),
    },

    elementStats: {
        list: (
            params: Record<string, any>,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<PaginatedResponse<ElementsEventType>>> =>
            apiGet(teamRoute(`elements/stats/${encodeParams(params, '?')}`), options),
        // Pagination URLs come from a response body.
        page: (
            url: string,
            options: ToolbarApiOptions
        ): Promise<ToolbarApiResult<PaginatedResponse<ElementsEventType>>> =>
            apiGet(url, { ...options, urlConstruction: 'use-as-provided' }),
    },
}
