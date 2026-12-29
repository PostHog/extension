import { extensionBrowser } from '~/browser/extensionApi'
import { lockStorage } from '~/browser/privateStorage'
import type { ToolbarProject, ToolbarRouteScope } from '~/lib/toolbar/toolbarProject'
import type { ApiRequest, ApiRequestBody, ApiResponse, TabBinding } from '~/messaging/backgroundMessages'

import { authorizedFetch } from './session'

const BINDING_KEY_PREFIX = 'posthogTabBinding:'

const bindingKey = (tabId: number): string => `${BINDING_KEY_PREFIX}${tabId}`

/** Session storage survives a restart of the background worker, and the browser clears it when the browser closes. */
export async function bindTab(binding: TabBinding): Promise<void> {
    // The panel injects the content script after this, so the script never sees storage it could read.
    await lockStorage()
    await extensionBrowser.storage.session.set({ [bindingKey(binding.tabId)]: binding })
}

export async function unbindTab(tabId: number): Promise<void> {
    await extensionBrowser.storage.session.remove(bindingKey(tabId))
}

async function getBinding(tabId: number): Promise<TabBinding | null> {
    const key = bindingKey(tabId)
    return ((await extensionBrowser.storage.session.get(key))[key] as TabBinding | undefined) ?? null
}

/** Every request the page tools make. `:id` stands for a number. */
const ALLOWED_ROUTES: { method: string; scope: ToolbarRouteScope; path: string }[] = [
    { method: 'GET', scope: 'project', path: 'actions/' },
    { method: 'POST', scope: 'project', path: 'actions/' },
    { method: 'PATCH', scope: 'project', path: 'actions/:id/' },
    { method: 'GET', scope: 'project', path: 'web_experiments/' },
    { method: 'POST', scope: 'project', path: 'web_experiments/' },
    { method: 'PATCH', scope: 'project', path: 'web_experiments/:id/' },
    { method: 'GET', scope: 'project', path: 'feature_flags/my_flags' },
    { method: 'GET', scope: 'project', path: 'feature_flags/evaluation_reasons' },
    { method: 'GET', scope: 'project', path: 'event_definitions/' },
    { method: 'POST', scope: 'project', path: 'object_media_previews/' },
    { method: 'POST', scope: 'project', path: 'uploaded_media/' },
    { method: 'GET', scope: 'team', path: 'web_vitals' },
    { method: 'GET', scope: 'team', path: 'elements/stats/' },
    { method: 'GET', scope: 'team', path: 'heatmaps/' },
    { method: 'GET', scope: 'team', path: 'heatmaps/events/' },
    { method: 'POST', scope: 'team', path: 'saved/capture/' },
]

/** Returns the URL to request, or null when the page tools have no business requesting it. */
export function resolveApiUrl(
    { method, path }: Pick<ApiRequest, 'method' | 'path'>,
    uiHost: string,
    project: ToolbarProject
): URL | null {
    let url: URL
    try {
        url = new URL(path, uiHost)
    } catch {
        return null
    }

    if (!path.startsWith('/') || url.origin !== uiHost) {
        return null
    }

    // Matched after URL parsing, so `..` segments are already resolved.
    const match = url.pathname.match(/^\/api\/projects\/(\d+)\/(.+)$/)
    if (!match) {
        return null
    }

    const id = Number(match[1])
    const template = match[2].replace(/(^|\/)\d+(?=\/)/g, '$1:id')
    const allowed = ALLOWED_ROUTES.some(
        (route) =>
            route.method === method &&
            route.path === template &&
            id === (route.scope === 'project' ? project.projectId : project.teamId)
    )
    return allowed ? url : null
}

function toRequestInit(method: string, body: ApiRequestBody | undefined): RequestInit {
    if (!body) {
        return { method }
    }

    if (body.kind === 'json') {
        return { method, headers: { 'Content-Type': 'application/json' }, body: body.json }
    }

    const form = new FormData()
    for (const field of body.fields) {
        if ('base64' in field) {
            const bytes = Uint8Array.from(atob(field.base64), (character) => character.charCodeAt(0))
            form.append(field.name, new Blob([bytes], { type: field.contentType }), field.fileName)
        } else {
            form.append(field.name, field.value)
        }
    }

    // The browser sets the content type, which carries the multipart boundary.
    return { method, body: form }
}

export async function handleApiRequest(tabId: number, origin: string, request: ApiRequest): Promise<ApiResponse> {
    const binding = await getBinding(tabId)
    if (!binding || binding.origin !== origin) {
        return { kind: 'refused' }
    }

    const { uiHost, project } = binding
    const url = resolveApiUrl(request, uiHost, project)
    if (!url) {
        return { kind: 'refused' }
    }

    try {
        const result = await authorizedFetch(
            { uiHost, teamId: project.teamId },
            url,
            toRequestInit(request.method, request.body)
        )
        if (result.status === 'signed-out') {
            return { kind: 'signed-out' }
        }

        if (result.status === 'unavailable') {
            return { kind: 'network-error' }
        }

        return { kind: 'response', status: result.response.status, body: await result.response.text() }
    } catch {
        return { kind: 'network-error' }
    }
}
