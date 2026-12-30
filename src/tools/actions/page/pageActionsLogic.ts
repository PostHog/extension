import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'

import type { ActionSaveResult, PageActionsState } from '~/messaging/pageProtocol'
import type { ActionForm } from '~/tools/actions/types'
import type { ActionType, ElementType } from '~/types'

import { actionsLogic } from './actionsLogic'
import { actionsTabLogic } from './actionsTabLogic'

export type PageActionsCommand =
    | { type: 'select-action'; id: number | null }
    | { type: 'new-action'; fromSelectedElement: boolean }
    | { type: 'set-action-form'; form: ActionForm }
    | { type: 'inspect-for-action-step'; index: number | null }
    | { type: 'save-action' }

export interface pageActionsLogicValues {
    allActionsLoading: boolean // actionsLogic
    sortedActions: ActionType[] // actionsLogic
    actionForm: ActionForm // actionsTabLogic
    actionFormElementsChains: Record<number, ElementType[]> // actionsTabLogic
    inspectingElement: number | null // actionsTabLogic
    isActionFormSubmitting: boolean // actionsTabLogic
    actionsList: PageActionsState['actions']
    formRevision: number
    pageState: PageActionsState
    saveResult: ActionSaveResult | null
}

export interface pageActionsLogicActions {
    actionCreatedSuccess: (action: ActionType) => {
        action: ActionType
    } // actionsTabLogic
    inspectElementSelected: (
        element: HTMLElement,
        index: number | null
    ) => {
        element: HTMLElement
        index: number | null
    } // actionsTabLogic
    newAction: (element?: HTMLElement | undefined) => {
        element: HTMLElement | null
    } // actionsTabLogic
    selectAction: (id: number | null) => {
        id: number | null
    } // actionsTabLogic
    submitActionFormFailure: (
        error: Error,
        errors: Record<string, any>
    ) => {
        error: Error
        errors: Record<string, any>
    } // actionsTabLogic
    handleCommand: (command: PageActionsCommand) => {
        command: PageActionsCommand
    }
    setSaveResult: (saveResult: ActionSaveResult | null) => {
        saveResult: ActionSaveResult | null
    }
}

export interface pageActionsLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        actionsList: (sortedActions: ActionType[]) => PageActionsState['actions']
        pageState: (
            allActionsLoading: boolean,
            actionsList: {
                id: number
                name: string | null
            }[],
            selectedActionId: number | 'new' | null,
            actionForm: ActionForm,
            formRevision: number,
            actionFormElementsChains: Record<number, ElementType[]>,
            inspectingElement: number | null,
            isActionFormSubmitting: boolean,
            saveResult: ActionSaveResult | null
        ) => PageActionsState
    }
}

export type pageActionsLogicType = MakeLogicType<
    pageActionsLogicValues,
    pageActionsLogicActions,
    Record<string, any>,
    pageActionsLogicMeta
>

export const pageActionsLogic = kea<pageActionsLogicType>([
    path(['toolbar', 'extension', 'extensionPageActionsLogic']),
    connect(() => ({
        values: [
            actionsLogic,
            ['sortedActions', 'allActionsLoading'],
            actionsTabLogic,
            ['actionForm', 'actionFormElementsChains', 'inspectingElement', 'isActionFormSubmitting'],
        ],
        actions: [
            actionsTabLogic,
            ['actionCreatedSuccess', 'submitActionFormFailure', 'selectAction', 'newAction', 'inspectElementSelected'],
        ],
    })),
    actions({
        handleCommand: (command: PageActionsCommand) => ({ command }),
        setSaveResult: (saveResult: ActionSaveResult | null) => ({ saveResult }),
    }),
    reducers({
        saveResult: [
            null as ActionSaveResult | null,
            {
                setSaveResult: (_, { saveResult }) => saveResult,
                actionCreatedSuccess: (_, { action }) => ({
                    status: 'saved' as const,
                    actionId: action.id,
                    name: action.name ?? null,
                }),
                submitActionFormFailure: (_, { error }) => ({
                    status: 'failed' as const,
                    error: error?.message || 'Unknown error',
                }),
                selectAction: () => null,
                newAction: () => null,
            },
        ],
        // The panel edits its own copy of the form, and takes the page's copy only when the page changed it.
        formRevision: [
            0,
            {
                selectAction: (revision) => revision + 1,
                newAction: (revision) => revision + 1,
                inspectElementSelected: (revision) => revision + 1,
            },
        ],
    }),
    selectors({
        actionsList: [
            (s) => [s.sortedActions],
            (sortedActions: ActionType[]): PageActionsState['actions'] =>
                sortedActions.map(({ id, name }) => ({ id, name: name ?? null })),
        ],
        pageState: [
            (s) => [
                s.allActionsLoading,
                s.actionsList,
                actionsTabLogic.selectors.selectedActionId,
                s.actionForm,
                s.formRevision,
                s.actionFormElementsChains,
                s.inspectingElement,
                s.isActionFormSubmitting,
                s.saveResult,
            ],
            (
                allActionsLoading: boolean,
                actionsList: PageActionsState['actions'],
                selectedActionId: number | 'new' | null,
                actionForm: ActionForm,
                formRevision: number,
                actionFormElementsChains: Record<number, ElementType[]>,
                inspectingElement: number | null,
                isActionFormSubmitting: boolean,
                saveResult: ActionSaveResult | null
            ): PageActionsState => ({
                allActionsLoading,
                actions: actionsList,
                selectedActionId,
                actionForm,
                formRevision,
                actionFormElementsChains,
                inspectingElement,
                saving: isActionFormSubmitting,
                saveResult,
            }),
        ],
    }),
    listeners(({ actions }) => ({
        handleCommand: ({ command }) => {
            switch (command.type) {
                case 'select-action':
                    actionsTabLogic.actions.selectAction(command.id)
                    return
                case 'set-action-form':
                    actionsTabLogic.actions.setActionFormValues(command.form)
                    return
                case 'inspect-for-action-step':
                    actionsTabLogic.actions.inspectForElementWithIndex(command.index)
                    return
                case 'new-action':
                    // pageLogic handles it, because it also switches the mode.
                    return
                case 'save-action':
                    actions.setSaveResult(null)
                    actionsTabLogic.actions.submitActionForm()
                    return
            }
        },
    })),
])
