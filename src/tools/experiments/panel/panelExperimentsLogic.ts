import { MakeLogicType, actions, afterMount, connect, kea, listeners, path, reducers, selectors } from 'kea'
import { forms } from 'kea-forms'
import type { DeepPartial, DeepPartialMap, FieldName, ValidationErrorType } from 'kea-forms'
import { subscriptions } from 'kea-subscriptions'

import { PageFormSync } from '~/messaging/pageFormSync'
import type { ExperimentFormDraft, PageExperimentsState, PageState } from '~/messaging/pageProtocol'
import type { PageCommand } from '~/messaging/pageProtocol'
import { pageConnectionLogic } from '~/panel/pageConnectionLogic'
import { capturePageToolUsed } from '~/panel/usageEvents'
import type { PageExperimentsCommand } from '~/tools/experiments/page/pageExperimentsLogic'
import type { WebExperimentUrlMatchType } from '~/tools/experiments/types'

import { canRenameVariant, variantsWithUrlCondition } from './webExperimentEditorContext'

const EMPTY_EXPERIMENT_FORM: ExperimentFormDraft = { name: '', variants: {} }

export interface panelExperimentsLogicValues {
    pageState: PageState | null // pageConnectionLogic
    experimentForm: ExperimentFormDraft
    experimentFormAllErrors: Record<string, any>
    experimentFormChanged: boolean
    experimentFormErrors: DeepPartialMap<ExperimentFormDraft, ValidationErrorType>
    experimentFormHasErrors: boolean
    experimentFormManualErrors: Record<string, any>
    experimentFormTouched: boolean
    experimentFormTouches: Record<string, boolean>
    experimentFormValidationErrors: DeepPartialMap<ExperimentFormDraft, ValidationErrorType>
    experimentsState: PageExperimentsState | null
    filteredExperiments: PageExperimentsState['experiments']
    isExperimentFormSubmitting: boolean
    isExperimentFormValid: boolean
    saveRequested: boolean
    saving: boolean
    searchTerm: string
    showExperimentFormErrors: boolean
}

export interface panelExperimentsLogicActions {
    sendCommand: (message: PageCommand) => {
        message: PageCommand
    } // pageConnectionLogic
    renameVariant: (
        variant: string,
        newKey: string
    ) => {
        newKey: string
        variant: string
    }
    resetExperimentForm: (values?: ExperimentFormDraft) => {
        values?: ExperimentFormDraft
    }
    selectExperiment: (id: number | 'new' | null) => {
        id: number | 'new' | null
    }
    sendExperimentsCommand: (command: PageExperimentsCommand) => {
        command: PageExperimentsCommand
    }
    setExperimentFormManualErrors: (errors: Record<string, any>) => {
        errors: Record<string, any>
    }
    setExperimentFormValue: (
        key: FieldName,
        value: any
    ) => {
        name: FieldName
        value: any
    }
    setExperimentFormValues: (values: DeepPartial<ExperimentFormDraft>) => {
        values: DeepPartial<ExperimentFormDraft>
    }
    setSaveRequested: (saveRequested: boolean) => {
        saveRequested: boolean
    }
    setSearchTerm: (searchTerm: string) => {
        searchTerm: string
    }
    setTransformField: (
        variant: string,
        index: number,
        field: 'css' | 'html',
        value: string
    ) => {
        field: 'css' | 'html'
        index: number
        value: string
        variant: string
    }
    setVariantUrlCondition: (
        variant: string,
        url: string,
        urlMatchType: WebExperimentUrlMatchType
    ) => {
        url: string
        urlMatchType: WebExperimentUrlMatchType
        variant: string
    }
    submitExperimentForm: () => {
        value: boolean
    }
    submitExperimentFormFailure: (
        error: Error,
        errors: Record<string, any>
    ) => {
        error: Error
        errors: Record<string, any>
    }
    submitExperimentFormRequest: (experimentForm: ExperimentFormDraft) => {
        experimentForm: ExperimentFormDraft
    }
    submitExperimentFormSuccess: (experimentForm: ExperimentFormDraft) => {
        experimentForm: ExperimentFormDraft
    }
    touchExperimentFormField: (key: string) => {
        key: string
    }
}

export interface panelExperimentsLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        experimentsState: (pageState: PageState | null) => PageExperimentsState | null
        filteredExperiments: (
            experimentsState: PageExperimentsState | null,
            searchTerm: string
        ) => PageExperimentsState['experiments']
        saving: (experimentsState: PageExperimentsState | null, saveRequested: boolean) => boolean
    }
}

export type panelExperimentsLogicType = MakeLogicType<
    panelExperimentsLogicValues,
    panelExperimentsLogicActions,
    Record<string, any>,
    panelExperimentsLogicMeta
>

/**
 * The panel side of the experiments tool. The page runs the experiment logics and previews the variants, the
 * panel edits its own copy of the form.
 */
export const panelExperimentsLogic = kea<panelExperimentsLogicType>([
    path(['toolbar', 'extension', 'extensionExperimentsLogic']),
    connect(() => ({
        values: [pageConnectionLogic, ['pageState']],
        actions: [pageConnectionLogic, ['sendCommand']],
    })),
    actions({
        setSearchTerm: (searchTerm: string) => ({ searchTerm }),
        sendExperimentsCommand: (command: PageExperimentsCommand) => ({ command }),
        selectExperiment: (id: number | 'new' | null) => ({ id }),
        renameVariant: (variant: string, newKey: string) => ({ variant, newKey }),
        setTransformField: (variant: string, index: number, field: 'html' | 'css', value: string) => ({
            variant,
            index,
            field,
            value,
        }),
        setVariantUrlCondition: (variant: string, url: string, urlMatchType: WebExperimentUrlMatchType) => ({
            variant,
            url,
            urlMatchType,
        }),
        setSaveRequested: (saveRequested: boolean) => ({ saveRequested }),
    }),
    forms(({ actions }) => ({
        experimentForm: {
            defaults: EMPTY_EXPERIMENT_FORM,
            errors: ({ name }) => ({
                name: !name ? 'Please enter a name for this experiment' : undefined,
            }),
            submit: () => {
                actions.sendExperimentsCommand({ type: 'save-experiment' })
                capturePageToolUsed('save-experiment')
            },
            showErrorsOnTouch: true,
        },
    })),
    reducers({
        searchTerm: ['', { setSearchTerm: (_, { searchTerm }) => searchTerm }],
        // The page takes a moment to report that it started saving, so the button waits from the click.
        saveRequested: [
            false,
            {
                submitExperimentForm: () => true,
                // kea-forms fails the submit without calling submit when validation fails.
                submitExperimentFormFailure: () => false,
                setSaveRequested: (_, { saveRequested }) => saveRequested,
            },
        ],
    }),
    selectors({
        experimentsState: [
            (s) => [s.pageState],
            (pageState: PageState | null): PageExperimentsState | null => pageState?.experiments ?? null,
        ],
        filteredExperiments: [
            (s) => [s.experimentsState, s.searchTerm],
            (experimentsState: PageExperimentsState | null, searchTerm: string): PageExperimentsState['experiments'] =>
                (experimentsState?.experiments ?? []).filter(({ name }) =>
                    (name ?? '').toLowerCase().includes(searchTerm.trim().toLowerCase())
                ),
        ],
        saving: [
            (s) => [s.experimentsState, s.saveRequested],
            (experimentsState: PageExperimentsState | null, saveRequested: boolean): boolean =>
                saveRequested || !!experimentsState?.saving,
        ],
    }),
    listeners(({ actions, values, cache }) => ({
        sendExperimentsCommand: ({ command }) => {
            // Every command can make the page change the form, so the page gets the user's edits first.
            if (command.type !== 'set-experiment-form') {
                cache.formSync.flush()
            }

            actions.sendCommand({ tool: 'experiments', command })
        },
        setExperimentFormValue: () => cache.formSync.schedule(),
        setExperimentFormValues: () => cache.formSync.schedule(),
        selectExperiment: ({ id }) => {
            actions.sendExperimentsCommand({ type: 'select-experiment', id })
            if (id === 'new') {
                capturePageToolUsed('create-experiment')
            }
        },
        setTransformField: ({ variant, index, field, value }) => {
            const webVariant = values.experimentForm.variants[variant]
            if (webVariant) {
                actions.setExperimentFormValue('variants', {
                    ...values.experimentForm.variants,
                    [variant]: {
                        ...webVariant,
                        transforms: webVariant.transforms.map((transform, i) =>
                            i === index ? { ...transform, [field]: value } : transform
                        ),
                    },
                })
            }
        },
        setVariantUrlCondition: ({ variant, url, urlMatchType }) => {
            const nextVariants = variantsWithUrlCondition(values.experimentForm.variants, variant, url, urlMatchType)
            if (nextVariants) {
                actions.setExperimentFormValue('variants', nextVariants)
            }
        },
        renameVariant: ({ variant, newKey }) => {
            const { variants } = values.experimentForm
            if (!canRenameVariant(variants, variant, newKey)) {
                return
            }

            actions.setExperimentFormValues({
                variants: Object.fromEntries(
                    Object.entries(variants).map(([key, value]) => [key === variant ? newKey : key, value])
                ),
            })
            actions.sendExperimentsCommand({ type: 'select-experiment-variant', variant: newKey })
        },
    })),
    afterMount(({ actions, values, cache }) => {
        cache.formSync = new PageFormSync(() =>
            actions.sendCommand({
                tool: 'experiments',
                command: { type: 'set-experiment-form', form: values.experimentForm },
            })
        )
        cache.disposables.add(() => () => cache.formSync.cancel(), 'formSync')
    }),
    // Runs after afterMount above, which creates the form sync the first call reads.
    subscriptions(({ actions, values, cache }) => ({
        experimentsState: (page: PageExperimentsState | null) => {
            if (!page) {
                return
            }

            if (cache.formSync.adopt(page.selectedExperimentId, page.formRevision)) {
                actions.setSaveRequested(false)
                actions.resetExperimentForm(page.experimentForm)
            } else if (values.saveRequested && !page.saving && page.saveResult) {
                actions.setSaveRequested(false)
            }
        },
    })),
])
