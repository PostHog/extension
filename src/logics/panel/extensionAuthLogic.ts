import { MakeLogicType, actions, connect, kea, listeners, path, reducers } from 'kea'

import { connect as connectProject } from '~/browser/backgroundClient'
import type { SignInFailure, SignInResponse } from '~/messaging/backgroundMessages'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'

import { extensionPanelLogic } from './extensionPanelLogic'

/** `no-answer` means the background worker failed, not PostHog. */
export type AuthFailure = SignInFailure | 'no-answer'

export interface extensionAuthLogicValues {
    uiHost: string // extensionPanelLogic
    authenticating: boolean
    failure: AuthFailure | null
}

export interface extensionAuthLogicActions {
    authenticate: () => {
        value: true
    }
    authenticateFailure: (failure: AuthFailure) => {
        failure: AuthFailure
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
        actions: [extensionPanelLogic, ['retry', 'setUiHost', 'switchProject']],
    })),
    actions({
        /** Opens a window, so it takes a click. */
        authenticate: true,
        authenticateSuccess: true,
        authenticateFailure: (failure: AuthFailure) => ({ failure }),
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
            },
        ],
    }),
    listeners(({ actions, values }) => ({
        authenticate: async () => {
            const result = await connectProject(values.uiHost).catch(
                (): SignInResponse | { status: 'failed'; reason: 'no-answer' } => ({
                    status: 'failed',
                    reason: 'no-answer',
                })
            )
            // pinned: analytics event name
            toolbarPosthogJS.capture('toolbar extension authenticated', {
                status: result.status === 'signed-in' ? 'success' : 'error',
                // Every sign-in starts with a click. Insights may still filter on this.
                interactive: true,
                error: result.status === 'failed' ? result.reason : undefined,
            })

            if (result.status === 'failed') {
                actions.authenticateFailure(result.reason)
                return
            }

            actions.authenticateSuccess()
            actions.retry()
        },
    })),
])
