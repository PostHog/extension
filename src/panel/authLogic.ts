import { MakeLogicType, actions, afterMount, connect, kea, listeners, path, reducers } from 'kea'

import { connect as connectProject, onSignInFinished } from '~/browser/backgroundClient'
import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { internalPosthog } from '~/lib/internalPosthog'
import type { SignInFailure, SignInFinished } from '~/messaging/backgroundMessages'

import { panelLogic } from './panelLogic'

/** `no-answer` means the background worker failed, not PostHog. */
export type AuthFailure = SignInFailure | 'no-answer'

type SignInResult = SignInFinished | { status: 'failed'; reason: 'no-answer' }

export interface authLogicValues {
    uiHost: string // panelLogic
    authenticating: boolean
    failure: AuthFailure | null
}

export interface authLogicActions {
    finishSignIn: (result: SignInResult) => {
        result: SignInResult
    }
    disconnectProject: (teamId: number) => {
        teamId: number
    } // panelLogic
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
    } // panelLogic
    setUiHost: (uiHost: string) => {
        uiHost: string
    } // panelLogic
    switchProject: (teamId: number) => {
        teamId: number
    } // panelLogic
}

export type authLogicType = MakeLogicType<authLogicValues, authLogicActions>

/** Connects a project to the extension. The OAuth token stays with the background worker. */
export const authLogic = kea<authLogicType>([
    path(['toolbar', 'extension', 'extensionAuthLogic']),
    connect(() => ({
        values: [panelLogic, ['uiHost']],
        actions: [panelLogic, ['disconnectProject', 'retry', 'setUiHost', 'switchProject']],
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
                internalPosthog.capture(ANALYTICS_EVENTS.AUTHENTICATED, {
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
