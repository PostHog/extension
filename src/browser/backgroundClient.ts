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

async function send(message: PanelMessage | ApiRequestMessage): Promise<unknown> {
    const response = await extensionBrowser.runtime.sendMessage(message)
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
