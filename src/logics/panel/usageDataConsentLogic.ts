import { MakeLogicType, actions, afterMount, connect, kea, listeners, path, reducers } from 'kea'

import { asksForUsageData, getUsageDataAnswer, saveUsageDataAnswer } from '~/browser/usageDataConsent'

import { extensionPanelLogic } from './extensionPanelLogic'

/** `undefined` while the panel doesn't know the answer, and `null` before the person answers. */
type UsageDataAnswer = boolean | null | undefined

export interface usageDataConsentLogicValues {
    answer: UsageDataAnswer
}

export interface usageDataConsentLogicActions {
    answerUsageData: (allowed: boolean) => { allowed: boolean }
    loadAnswer: () => { value: true }
    setAnswer: (answer: boolean | null) => { answer: boolean | null }
    setUsageDataAllowed: (allowed: boolean) => { allowed: boolean } // extensionPanelLogic
}

export type usageDataConsentLogicType = MakeLogicType<usageDataConsentLogicValues, usageDataConsentLogicActions>

/** The panel's own question about usage data. Only Safari needs it, so in other browsers the answer stays undefined. */
export const usageDataConsentLogic = kea<usageDataConsentLogicType>([
    path(['toolbar', 'extension', 'usageDataConsentLogic']),
    connect(() => ({ actions: [extensionPanelLogic, ['setUsageDataAllowed']] })),

    actions({
        answerUsageData: (allowed: boolean) => ({ allowed }),
        loadAnswer: true,
        setAnswer: (answer: boolean | null) => ({ answer }),
    }),

    reducers({
        answer: [
            undefined as UsageDataAnswer,
            { setAnswer: (_, { answer }) => answer, answerUsageData: (_, { allowed }) => allowed },
        ],
    }),

    listeners(({ actions }) => ({
        answerUsageData: async ({ allowed }) => {
            await saveUsageDataAnswer(allowed)
        },
        loadAnswer: async () => {
            if (asksForUsageData()) {
                actions.setAnswer(await getUsageDataAnswer())
            }
        },
        // Another window's panel can change the answer. It also says "not allowed" before any answer, so this reads it.
        setUsageDataAllowed: () => actions.loadAnswer(),
    })),

    afterMount(({ actions }) => {
        actions.loadAnswer()
    }),
])
