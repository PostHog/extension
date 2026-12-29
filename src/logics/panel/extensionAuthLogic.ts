import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'
import { subscriptions } from 'kea-subscriptions'

import { isSignedIn, signIn, signOut } from '~/browser/backgroundClient'
import type { SignInFailure, SignInResponse } from '~/messaging/backgroundMessages'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import type { SessionUser } from '~/types'

import { extensionPanelLogic } from './extensionPanelLogic'

export type ToolbarAuthStatus = 'loading' | 'signed-out' | 'authenticating' | 'authenticated' | 'failed'

/** `no-answer` means the background worker failed, not PostHog. */
export type AuthFailure = SignInFailure | 'no-answer'

export interface extensionAuthLogicValues {
    uiHost: string // extensionPanelLogic
    user: SessionUser | null // extensionPanelLogic
    authStatus: ToolbarAuthStatus
    authenticating: boolean
    currentKey: string | null
    failure: AuthFailure | null
    loadedKey: string | null
    signedIn: boolean
}

export interface extensionAuthLogicActions {
    authenticate: (interactive: true) => {
        interactive: true
    }
    authenticateFailure: (failure: AuthFailure) => {
        failure: AuthFailure
    }
    loadSession: (key: string) => {
        key: string
    }
    sessionExpired: () => {
        value: true
    }
    setSession: (
        key: string,
        signedIn: boolean
    ) => {
        key: string
        signedIn: boolean
    }
}

export interface extensionAuthLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        currentKey: (uiHost: string, user: SessionUser | null) => string | null
        authStatus: (
            currentKey: string | null,
            loadedKey: string | null,
            signedIn: boolean,
            authenticating: boolean,
            failure: AuthFailure | null
        ) => ToolbarAuthStatus
    }
}

export type extensionAuthLogicType = MakeLogicType<
    extensionAuthLogicValues,
    extensionAuthLogicActions,
    Record<string, any>,
    extensionAuthLogicMeta
>

/**
 * Whether the page tools can use the project the panel shows. They use an OAuth token, which only the background
 * worker sees.
 */
export const extensionAuthLogic = kea<extensionAuthLogicType>([
    path(['toolbar', 'extension', 'extensionAuthLogic']),
    connect(() => ({
        values: [extensionPanelLogic, ['uiHost', 'user']],
    })),
    actions({
        loadSession: (key: string) => ({ key }),
        setSession: (key: string, signedIn: boolean) => ({ key, signedIn }),
        sessionExpired: true,
        /** Opens a window, so it takes a click. */
        authenticate: (interactive: true) => ({ interactive }),
        authenticateFailure: (failure: AuthFailure) => ({ failure }),
    }),
    reducers({
        loadedKey: [null as string | null, { setSession: (_, { key }) => key }],
        signedIn: [
            false,
            { loadSession: () => false, setSession: (_, { signedIn }) => signedIn, sessionExpired: () => false },
        ],
        authenticating: [
            false,
            { authenticate: () => true, setSession: () => false, authenticateFailure: () => false },
        ],
        failure: [
            null as AuthFailure | null,
            { authenticate: () => null, authenticateFailure: (_, { failure }) => failure, loadSession: () => null },
        ],
    }),
    selectors({
        currentKey: [
            (s) => [s.uiHost, s.user],
            (uiHost: string, user: SessionUser | null): string | null => (user ? `${uiHost}|${user.team.id}` : null),
        ],
        authStatus: [
            (s) => [s.currentKey, s.loadedKey, s.signedIn, s.authenticating, s.failure],
            (
                currentKey: string | null,
                loadedKey: string | null,
                signedIn: boolean,
                authenticating: boolean,
                failure: AuthFailure | null
            ): ToolbarAuthStatus => {
                if (authenticating) {
                    return 'authenticating'
                }

                if (!currentKey || currentKey !== loadedKey) {
                    return 'loading'
                }

                if (signedIn) {
                    return 'authenticated'
                }

                return failure ? 'failed' : 'signed-out'
            },
        ],
    }),
    listeners(({ actions, values }) => ({
        loadSession: async ({ key }) => {
            const { uiHost, user } = values
            const signedIn = user ? await isSignedIn({ uiHost, teamId: user.team.id }).catch(() => false) : false
            if (values.currentKey === key) {
                actions.setSession(key, signedIn)
            }
        },
        sessionExpired: () => {
            const { uiHost, user } = values
            if (user) {
                void signOut({ uiHost, teamId: user.team.id }).catch(() => undefined)
            }
        },
        authenticate: async ({ interactive }) => {
            const { uiHost, user, currentKey: key } = values
            if (!key || !user) {
                actions.authenticateFailure('no-answer')
                return
            }

            const result = await signIn({ uiHost, teamId: user.team.id }).catch(
                (): SignInResponse | { status: 'failed'; reason: 'no-answer' } => ({
                    status: 'failed',
                    reason: 'no-answer',
                })
            )
            // pinned: analytics event name
            toolbarPosthogJS.capture('toolbar extension authenticated', {
                status: result.status === 'signed-in' ? 'success' : 'error',
                interactive,
                error: result.status === 'failed' ? result.reason : undefined,
            })

            if (result.status === 'failed') {
                actions.authenticateFailure(result.reason)
                return
            }

            actions.setSession(key, true)
            const currentKey = values.currentKey
            if (currentKey && currentKey !== key) {
                // The person switched project or host while the window was open.
                actions.loadSession(currentKey)
            }
        },
    })),
    subscriptions(({ actions }) => ({
        currentKey: (currentKey: string | null) => {
            if (currentKey) {
                actions.loadSession(currentKey)
            }
        },
    })),
])
