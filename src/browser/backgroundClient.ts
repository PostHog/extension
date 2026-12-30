import { delay } from '~/lib/utils/async'
import { asRecord } from '~/lib/utils/records'
import {
    API_REQUEST_MESSAGE,
    ApiRequest,
    ApiRequestMessage,
    ApiResponse,
    BIND_TAB_MESSAGE,
    CONNECT_MESSAGE,
    DISCONNECT_PROJECT_MESSAGE,
    PANEL_CONTEXT_MESSAGE,
    PanelContextResponse,
    PanelMessage,
    SELECT_PROJECT_MESSAGE,
    SIGN_IN_FINISHED_MESSAGE,
    SessionKey,
    SignInFinished,
    SignInResponse,
    TabBinding,
    WAKE_MESSAGE,
} from '~/messaging/backgroundMessages'

import { extensionBrowser } from './extensionApi'

type Message = PanelMessage | ApiRequestMessage

const NO_RECEIVER_ERROR = 'Receiving end does not exist'
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 100

/** The same error can mean that the background stopped after it got the message, so a change isn't sent twice. */
function canRepeat(message: Message): boolean {
    if (message.type === API_REQUEST_MESSAGE) {
        return message.request.method === 'GET'
    }

    return message.type !== CONNECT_MESSAGE
}

/**
 * Firefox stops an idle background page, and loses a message that arrives while it does. The next message starts the
 * page again.
 */
async function deliver(message: Message, attempt = 1): Promise<unknown> {
    try {
        return await extensionBrowser.runtime.sendMessage(message)
    } catch (error) {
        const wasLost = error instanceof Error && error.message.includes(NO_RECEIVER_ERROR)
        if (!wasLost || !canRepeat(message) || attempt === MAX_ATTEMPTS) {
            throw error
        }
    }

    await delay(RETRY_DELAY_MS)
    return await deliver(message, attempt + 1)
}

async function send(message: Message): Promise<unknown> {
    const response = await deliver(message)

    if (response === undefined || response === null) {
        throw new Error('The extension did not answer')
    }

    return response
}

/** Opens PostHog's consent screen, where the person picks a project. Call it only from a click. */
export async function connect(uiHost: string): Promise<SignInResponse> {
    // A repeated sign-in could open a second window, so a message that is safe to repeat starts the background first.
    await send({ type: WAKE_MESSAGE })

    return (await send({ type: CONNECT_MESSAGE, uiHost })) as SignInResponse
}

/** Returns a function that removes the listener. */
export function onSignInFinished(handler: (response: SignInFinished) => void): () => void {
    const { onMessage } = extensionBrowser.runtime
    const listener = (message: unknown): void => {
        const { type, response } = asRecord(message)
        if (type === SIGN_IN_FINISHED_MESSAGE) {
            handler(response as SignInFinished)
        }
    }

    onMessage.addListener(listener)
    return () => onMessage.removeListener(listener)
}

/** What the panel shows for this host: the current project, and the others the person connected. */
export async function fetchPanelContext(uiHost: string): Promise<PanelContextResponse> {
    return (await send({ type: PANEL_CONTEXT_MESSAGE, uiHost })) as PanelContextResponse
}

export async function selectProject(key: SessionKey): Promise<void> {
    await send({ type: SELECT_PROJECT_MESSAGE, key })
}

export async function disconnectProject(key: SessionKey): Promise<void> {
    await send({ type: DISCONNECT_PROJECT_MESSAGE, key })
}

/** Lets the page tools in a tab use a session. */
export async function bindTab(binding: TabBinding): Promise<void> {
    await send({ type: BIND_TAB_MESSAGE, binding })
}

/** Sends an API request with the session of this tab. Only the page tools can call it. */
export async function sendApiRequest(request: ApiRequest): Promise<ApiResponse> {
    return (await send({ type: API_REQUEST_MESSAGE, request })) as ApiResponse
}
