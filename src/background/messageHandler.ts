import { type MessageSender, extensionBrowser } from '~/browser/extensionApi'
import { asToolbarProject } from '~/lib/toolbar/toolbarProject'
import { isRecord } from '~/lib/utils/records'
import {
    API_REQUEST_MESSAGE,
    ApiRequest,
    ApiRequestBody,
    BIND_TAB_MESSAGE,
    CONNECT_MESSAGE,
    DISCONNECT_PROJECT_MESSAGE,
    FormField,
    PANEL_CONTEXT_MESSAGE,
    SELECT_PROJECT_MESSAGE,
    SessionKey,
    TabBinding,
    WAKE_MESSAGE,
} from '~/messaging/backgroundMessages'
import { canonicalizeUiHost } from '~/shared/uiHost'

import { setCurrentProject } from './connectedProjects'
import { bindTab, handleApiRequest } from './pageApi'
import { connectProject, disconnectProject, loadPanelContext } from './panelContext'

function isPanel(sender: MessageSender): boolean {
    // In Safari the panel's URL also carries the window it belongs to.
    const [page] = (sender.url ?? '').split('?')
    return sender.id === extensionBrowser.runtime.id && page === extensionBrowser.runtime.getURL('panel.html')
}

/** The site of a content script in a tab's main page, or null for any other sender. */
function pageOf(sender: MessageSender): { tabId: number; origin: string } | null {
    if (sender.id !== extensionBrowser.runtime.id || sender.tab?.id === undefined || sender.frameId !== 0) {
        return null
    }

    try {
        const { protocol, origin } = new URL(sender.url ?? '')
        return protocol === 'https:' || protocol === 'http:' ? { tabId: sender.tab.id, origin } : null
    } catch {
        return null
    }
}

const isUiHost = (value: unknown): value is string => typeof value === 'string' && canonicalizeUiHost(value) === value

function parseSessionKey(value: unknown): SessionKey | null {
    return isRecord(value) && isUiHost(value.uiHost) && Number.isSafeInteger(value.teamId)
        ? { uiHost: value.uiHost, teamId: value.teamId as number }
        : null
}

function parseBinding(value: unknown): TabBinding | null {
    if (!isRecord(value) || !Number.isSafeInteger(value.tabId) || !isRecord(value.project)) {
        return null
    }

    const { uiHost, origin } = value
    const project = asToolbarProject(value.project.teamId, value.project.projectId)
    if (!project || !isUiHost(uiHost) || typeof origin !== 'string') {
        return null
    }

    return { tabId: value.tabId as number, origin, uiHost, project }
}

function isFormField(field: unknown): field is FormField {
    if (!isRecord(field) || typeof field.name !== 'string') {
        return false
    }

    return (
        typeof field.value === 'string' ||
        [field.base64, field.contentType, field.fileName].every((part) => typeof part === 'string')
    )
}

function isRequestBody(body: unknown): body is ApiRequestBody {
    if (!isRecord(body)) {
        return false
    }

    return body.kind === 'json'
        ? typeof body.json === 'string'
        : body.kind === 'form' && Array.isArray(body.fields) && body.fields.every(isFormField)
}

function isApiRequest(request: unknown): request is ApiRequest {
    return (
        isRecord(request) &&
        typeof request.method === 'string' &&
        typeof request.path === 'string' &&
        (request.body === undefined || isRequestBody(request.body))
    )
}

/** Returns the answer to a message, or undefined for a message or a sender the worker doesn't serve. */
export function handleMessage(message: unknown, sender: MessageSender): Promise<unknown> | undefined {
    if (!isRecord(message)) {
        return undefined
    }

    if (message.type === API_REQUEST_MESSAGE) {
        const page = pageOf(sender)
        return page && isApiRequest(message.request)
            ? handleApiRequest(page.tabId, page.origin, message.request)
            : undefined
    }

    return isPanel(sender) ? handlePanelMessage(message) : undefined
}

function handlePanelMessage(message: Record<string, unknown>): Promise<unknown> | undefined {
    switch (message.type) {
        case WAKE_MESSAGE:
            return Promise.resolve(true)
        case CONNECT_MESSAGE:
            return isUiHost(message.uiHost) ? connectProject(message.uiHost) : undefined
        case PANEL_CONTEXT_MESSAGE:
            return isUiHost(message.uiHost) ? loadPanelContext(message.uiHost) : undefined
        case SELECT_PROJECT_MESSAGE: {
            const key = parseSessionKey(message.key)
            return key ? setCurrentProject(key).then(() => true) : undefined
        }
        case DISCONNECT_PROJECT_MESSAGE: {
            const key = parseSessionKey(message.key)
            return key ? disconnectProject(key).then(() => true) : undefined
        }
        case BIND_TAB_MESSAGE: {
            const binding = parseBinding(message.binding)
            return binding ? bindTab(binding).then(() => true) : undefined
        }
        default:
            return undefined
    }
}

export function listenForMessages(): void {
    extensionBrowser.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const response = handleMessage(message, sender)
        if (!response) {
            return false
        }

        // Without an answer the sender's promise rejects, which every sender treats as a failure.
        response.then(sendResponse, () => sendResponse(undefined))
        return true
    })
}
