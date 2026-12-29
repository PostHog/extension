import { combineUrl, encodeParams } from 'kea-router'

import { sendApiRequest } from '~/browser/backgroundClient'
import { ToolbarRouteScope, toolbarScopedPath } from '~/lib/toolbar/toolbarProject'
import type { ApiRequestBody, FormField } from '~/messaging/backgroundMessages'

import { toolbarConfigLogic } from './toolbarConfigLogic'
import { ToolbarRequestError } from './toolbarRequestError'

/** The API path for the session's project, or null without a session. */
export function toolbarApiPath(scope: ToolbarRouteScope, path: string): string | null {
    const project = toolbarConfigLogic.findMounted()?.values.project
    return project ? toolbarScopedPath(project, scope, path) : null
}

async function toBase64(file: Blob): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
    })
    return dataUrl.slice(dataUrl.indexOf(',') + 1)
}

async function toRequestBody(payload: Record<string, any> | FormData | undefined): Promise<ApiRequestBody | undefined> {
    if (!payload) {
        return undefined
    }
    if (!(payload instanceof FormData)) {
        return { kind: 'json', json: JSON.stringify(payload) }
    }

    const fields = await Promise.all(
        // A Firefox content script can't iterate what `entries()` returns.
        [...payload].map(
            async ([name, value]): Promise<FormField> =>
                typeof value === 'string'
                    ? { name, value }
                    : { name, fileName: value.name, contentType: value.type, base64: await toBase64(value) }
        )
    )
    return { kind: 'form', fields }
}

/** Pagination links come from the API with a host in them. The worker sends every request to the session's own host. */
function toRequestPath(url: string, urlConstruction: 'full' | 'use-as-provided'): string {
    if (urlConstruction === 'use-as-provided') {
        const { pathname, search } = new URL(url, window.location.origin)
        return pathname + search
    }

    const { pathname, searchParams } = combineUrl(url)
    return `${pathname}${encodeParams(searchParams, '?')}`
}

/** Browsers refuse a body, even an empty one, on these. */
const STATUSES_WITHOUT_BODY = [204, 205, 304]

const emptyResults = (status: number): Response => new Response(JSON.stringify({ results: [] }), { status })

/**
 * Asks the background worker to send an API request, because the page tools have no token. It throws when the request
 * never reached PostHog, like `fetch`.
 *
 * Prefer `toolbarApi`, which adds the same failure handling and messages to every request. Use this only for code that
 * needs the `Response` itself.
 */
export async function toolbarFetch(
    url: string,
    method: string = 'GET',
    payload?: Record<string, any> | FormData,
    /** `use-as-provided` keeps the query string exactly as it is, for links that come from the API. */
    urlConstruction: 'full' | 'use-as-provided' = 'full'
): Promise<Response> {
    const logic = toolbarConfigLogic.findMounted()
    if (!logic?.values.isAuthenticated) {
        return emptyResults(401)
    }

    const result = await sendApiRequest({
        method,
        path: toRequestPath(url, urlConstruction),
        body: await toRequestBody(payload),
    })

    if (result.kind === 'network-error') {
        throw new TypeError('Failed to fetch')
    }
    if (result.kind === 'refused') {
        return emptyResults(400)
    }
    if (result.kind === 'signed-out') {
        logic.actions.tokenExpired()
        return emptyResults(401)
    }

    if (result.status === 403) {
        // The token lost access to the project, or the person did. Signing in again is the only way to tell them apart.
        logic.actions.tokenExpired()
    }
    return new Response(STATUSES_WITHOUT_BODY.includes(result.status) ? null : result.body, { status: result.status })
}

export interface ToolbarMediaUploadResponse {
    id: string
    image_location: string
    name: string
}

export async function toolbarUploadMedia(file: File): Promise<{ id: string; url: string; fileName: string }> {
    const uploadPath = toolbarApiPath('project', 'uploaded_media/')
    if (!uploadPath) {
        throw new ToolbarRequestError('Toolbar not authenticated', 401)
    }

    const formData = new FormData()
    formData.append('image', file)
    const response = await toolbarFetch(uploadPath, 'POST', formData)

    if (response.status === 401) {
        throw new ToolbarRequestError('Authentication expired', 401)
    }
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new ToolbarRequestError(errorData.detail || `Upload failed: ${response.status}`, response.status)
    }

    const data: ToolbarMediaUploadResponse = await response.json()
    return { id: data.id, url: data.image_location, fileName: data.name }
}
