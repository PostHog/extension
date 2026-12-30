import {
    API_REQUEST_MESSAGE,
    ApiRequest,
    ApiRequestMessage,
    ApiResponse,
    BIND_TAB_MESSAGE,
    PanelMessage,
    SESSION_STATUS_MESSAGE,
    SIGN_IN_MESSAGE,
    SIGN_OUT_MESSAGE,
    SessionKey,
    SessionStatusResponse,
    SignInResponse,
    TabBinding,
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

    return message.type !== SIGN_IN_MESSAGE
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

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    return await deliver(message, attempt + 1)
}

async function send(message: Message): Promise<unknown> {
    const response = await deliver(message)

    if (response === undefined || response === null) {
        throw new Error('The extension did not answer')
    }

    return response
}

export async function isSignedIn(key: SessionKey): Promise<boolean> {
    return ((await send({ type: SESSION_STATUS_MESSAGE, key })) as SessionStatusResponse).signedIn
}

/** Opens PostHog's consent screen. Call it only from a click. */
export async function signIn(key: SessionKey): Promise<SignInResponse> {
    // A repeated sign-in could open a second window, so a message that is safe to repeat starts the background first.
    await isSignedIn(key)

    return (await send({ type: SIGN_IN_MESSAGE, key })) as SignInResponse
}

export async function signOut(key: SessionKey): Promise<void> {
    await send({ type: SIGN_OUT_MESSAGE, key })
}

/** Lets the page tools in a tab use a session. */
export async function bindTab(binding: TabBinding): Promise<void> {
    await send({ type: BIND_TAB_MESSAGE, binding })
}

/** Sends an API request with the session of this tab. Only the page tools can call it. */
export async function sendApiRequest(request: ApiRequest): Promise<ApiResponse> {
    return (await send({ type: API_REQUEST_MESSAGE, request })) as ApiResponse
}
