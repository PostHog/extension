import { MakeLogicType, actions, afterMount, connect, kea, listeners, path, reducers } from 'kea'

import { connect as connectProject, onSignInFinished } from '~/browser/backgroundClient'
import type { SignInFailure, SignInFinished } from '~/messaging/backgroundMessages'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'

import { extensionPanelLogic } from './extensionPanelLogic'

/** `no-answer` means the background worker failed, not PostHog. */
export type AuthFailure = SignInFailure | 'no-answer'

type SignInResult = SignInFinished | { status: 'failed'; reason: 'no-answer' }

export interface extensionAuthLogicValues {
    uiHost: string // extensionPanelLogic
    authenticating: boolean
    failure: AuthFailure | null
}

export interface extensionAuthLogicActions {
    finishSignIn: (result: SignInResult) => {
        result: SignInResult
    }
    disconnectProject: (teamId: number) => {
        teamId: number
    } // extensionPanelLogic
    authenticate: () => {
        value: true
    }
    authenticateFailure: (failure: AuthFailure | null) => {
        failure: AuthFailure | null
    }
    authenticateSuccess: () => {
        value: true
    }
    retry: () => {
        value: true
    } // extensionPanelLogic
    setUiHost: (uiHost: string) => {
        uiHost: string
    } // extensionPanelLogic
    switchProject: (teamId: number) => {
        teamId: number
    } // extensionPanelLogic
}

export type extensionAuthLogicType = MakeLogicType<extensionAuthLogicValues, extensionAuthLogicActions>

/** Connects a project to the extension. The OAuth token stays with the background worker. */
export const extensionAuthLogic = kea<extensionAuthLogicType>([
    path(['toolbar', 'extension', 'extensionAuthLogic']),
    connect(() => ({
        values: [extensionPanelLogic, ['uiHost']],
        actions: [extensionPanelLogic, ['disconnectProject', 'retry', 'setUiHost', 'switchProject']],
    })),
    actions({
        /** Opens a window, so it takes a click. */
        authenticate: true,
        finishSignIn: (result: SignInResult) => ({ result }),
        authenticateSuccess: true,
        /** Null when this panel didn't ask, or the person already chose another host. */
        authenticateFailure: (failure: AuthFailure | null) => ({ failure }),
    }),
    reducers({
        authenticating: [
            false,
            { authenticate: () => true, authenticateSuccess: () => false, authenticateFailure: () => false },
        ],
        failure: [
            null as AuthFailure | null,
            {
                authenticate: () => null,
                authenticateFailure: (_, { failure }) => failure,
                setUiHost: () => null,
                switchProject: () => null,
                disconnectProject: () => null,
            },
        ],
    }),
    listeners(({ actions, values, cache }) => ({
        authenticate: async () => {
            const { uiHost } = values
            cache.signInHost = uiHost
            const result = await connectProject(uiHost).catch((): SignInResult => ({
                status: 'failed',
                reason: 'no-answer',
            }))
            if (result.status !== 'waiting') {
                actions.finishSignIn(result)
            }
        },
        finishSignIn: ({ result }) => {
            const uiHost: string | null = cache.signInHost ?? null
            cache.signInHost = null
            if (uiHost !== null) {
                // pinned: analytics event name
                toolbarPosthogJS.capture('toolbar extension authenticated', {
                    status: result.status === 'signed-in' ? 'success' : 'error',
                    // Every sign-in starts with a click. Insights may still filter on this.
                    interactive: true,
                    error: result.status === 'failed' ? result.reason : undefined,
                })
            }

            if (result.status === 'failed') {
                actions.authenticateFailure(values.uiHost === uiHost ? result.reason : null)
                return
            }

            actions.authenticateSuccess()
            actions.retry()
        },
    })),
    afterMount(({ actions, cache }) => {
        // In Safari the result can also be for a panel that closed, so every panel looks for the new project.
        cache.disposables.add(() => onSignInFinished(actions.finishSignIn), 'signInFinished', {
            pauseOnPageHidden: false,
        })
    }),
])
