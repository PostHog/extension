import { useActions, useValues } from 'kea'
import { Form } from 'kea-forms'

import { IconArrowLeft, IconExternal } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription, Heading, Separator } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { extensionExperimentsLogic } from '~/logics/panel/extensionExperimentsLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { WebExperimentNameField } from '~/shared/experiments/WebExperimentNameField'
import { WebExperimentVariants } from '~/shared/experiments/WebExperimentVariants'
import { urls } from '~/shared/urls'

import { ExtensionExperimentEditorProvider } from './ExtensionExperimentEditorProvider'

export function ExtensionExperimentEditor(): JSX.Element | null {
    const { experimentsState, experimentForm, saving } = useValues(extensionExperimentsLogic)
    const { selectExperiment, sendExperimentsCommand } = useActions(extensionExperimentsLogic)
    const { projectUrl } = useValues(extensionPanelLogic)

    if (!experimentsState || experimentsState.selectedExperimentId === null) {
        return null
    }

    const { selectedExperimentId, addVariantAvailable, saveResult } = experimentsState
    const isNew = selectedExperimentId === 'new'

    return (
        <ExtensionExperimentEditorProvider>
            <Form
                logic={extensionExperimentsLogic}
                formKey="experimentForm"
                enableFormOnSubmit
                className="flex flex-col gap-2"
            >
                <div className="flex items-center gap-1">
                    <Button
                        size="icon"
                        aria-label="Back to the experiments"
                        tooltip="Back to the experiments"
                        onClick={() => selectExperiment(null)}
                        data-attr="toolbar-extension-experiment-back"
                    >
                        <IconArrowLeft />
                    </Button>
                    <Heading size="sm" className="m-0 min-w-0 flex-1 truncate">
                        {isNew ? 'New experiment' : experimentForm.name || 'Untitled'}
                    </Heading>
                    {!isNew && (
                        <Button
                            variant="link"
                            nativeButton={false}
                            render={
                                <LinkPrimitive to={projectUrl(urls.experiment(selectedExperimentId))} target="_blank" />
                            }
                        >
                            Open in PostHog <IconExternal />
                        </Button>
                    )}
                </div>
                {saveResult?.status === 'failed' && (
                    <Callout tone="destructive" role="alert">
                        <CalloutContent>
                            <CalloutDescription>Couldn't save the experiment: {saveResult.error}</CalloutDescription>
                        </CalloutContent>
                    </Callout>
                )}
                {isNew && (
                    <WebExperimentNameField
                        placeholder="For example: Pricing page conversion"
                        dataAttr="toolbar-extension-experiment-name"
                    />
                )}
                <WebExperimentVariants
                    onAdd={
                        addVariantAvailable
                            ? () => sendExperimentsCommand({ type: 'add-experiment-variant' })
                            : undefined
                    }
                    addDataAttr="toolbar-extension-experiment-add-variant"
                    onSelect={(variant) => sendExperimentsCommand({ type: 'select-experiment-variant', variant })}
                    hint="Open a variant to show it on the page."
                />
                <Separator />
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                        variant="outline"
                        onClick={() => selectExperiment(null)}
                        data-attr="toolbar-extension-experiment-cancel"
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        type="submit"
                        loading={saving}
                        data-attr="toolbar-extension-experiment-save"
                    >
                        {isNew ? 'Save as draft' : 'Save experiment'}
                    </Button>
                </div>
            </Form>
        </ExtensionExperimentEditorProvider>
    )
}
