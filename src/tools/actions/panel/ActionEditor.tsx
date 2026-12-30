import { useActions, useValues } from 'kea'
import { Form } from 'kea-forms'

import { IconArrowLeft, IconExternal } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription, Heading, Separator } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { urls } from '~/lib/urls'
import { panelLogic } from '~/panel/panelLogic'

import { ActionFormFields } from './ActionFormFields'
import { panelActionsLogic } from './panelActionsLogic'
import { SelectorEditingModal } from './SelectorEditingModal'

export function ActionEditor(): JSX.Element | null {
    const { actionsState, actionForm, editingSelector, saving } = useValues(panelActionsLogic)
    const { selectAction, inspectForStep, setActionFormValue, setEditingSelector, applySelector } =
        useActions(panelActionsLogic)
    const { projectUrl } = useValues(panelLogic)

    if (!actionsState || actionsState.selectedActionId === null) {
        return null
    }

    const { selectedActionId, inspectingElement, actionFormElementsChains, saveResult } = actionsState
    const steps = actionForm.steps ?? []
    const isNew = selectedActionId === 'new'

    return (
        <>
            <SelectorEditingModal
                isOpen={editingSelector !== null}
                setIsOpen={() => setEditingSelector(null)}
                activeElementChain={editingSelector !== null ? (actionFormElementsChains[editingSelector] ?? []) : []}
                startingSelector={editingSelector !== null ? steps[editingSelector]?.selector : null}
                checkUniqueness={false}
                onChange={(selector) => {
                    if (selector && editingSelector !== null) {
                        applySelector(editingSelector, selector)
                    }
                }}
            />
            <Form logic={panelActionsLogic} formKey="actionForm" enableFormOnSubmit className="flex flex-col gap-2">
                <div className="flex items-center gap-1">
                    <Button
                        size="icon"
                        aria-label="Back to the actions"
                        tooltip="Back to the actions"
                        onClick={() => selectAction(null)}
                        data-attr="action-back"
                    >
                        <IconArrowLeft />
                    </Button>
                    <Heading size="sm" className="m-0 min-w-0 flex-1 truncate">
                        {isNew ? 'New action' : 'Edit action'}
                    </Heading>
                    {!isNew && (
                        <Button
                            variant="link"
                            nativeButton={false}
                            render={<LinkPrimitive to={projectUrl(urls.action(selectedActionId))} target="_blank" />}
                        >
                            Open in PostHog <IconExternal />
                        </Button>
                    )}
                </div>
                {saveResult?.status === 'failed' && (
                    <Callout tone="destructive" role="alert">
                        <CalloutContent>
                            <CalloutDescription>Couldn't save the action: {saveResult.error}</CalloutDescription>
                        </CalloutContent>
                    </Callout>
                )}
                <ActionFormFields
                    steps={steps}
                    inspectingElement={inspectingElement}
                    onInspect={inspectForStep}
                    onEditSelector={setEditingSelector}
                    onChangeSteps={(steps) => setActionFormValue('steps', steps)}
                    placeholder="For example: Clicked sign up"
                    nameDataAttr="action-name"
                    addStepDataAttr="action-add-step"
                />
                <Separator />
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="outline" onClick={() => selectAction(null)} data-attr="action-cancel">
                        Cancel
                    </Button>
                    <Button variant="primary" type="submit" loading={saving} data-attr="action-save">
                        {isNew ? 'Create action' : 'Save action'}
                    </Button>
                </div>
            </Form>
        </>
    )
}
