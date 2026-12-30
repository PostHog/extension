import { useActions, useValues } from 'kea'
import { Form } from 'kea-forms'

import { IconArrowLeft, IconExternal } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription, Heading, Separator } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { urls } from '~/lib/urls'
import { panelLogic } from '~/panel/panelLogic'

import { ExperimentEditorProvider } from './ExperimentEditorProvider'
import { panelExperimentsLogic } from './panelExperimentsLogic'
import { WebExperimentNameField } from './WebExperimentNameField'
import { WebExperimentVariants } from './WebExperimentVariants'

export function ExperimentEditor(): JSX.Element | null {
    const { experimentsState, experimentForm, saving } = useValues(panelExperimentsLogic)
    const { selectExperiment, sendExperimentsCommand } = useActions(panelExperimentsLogic)
    const { projectUrl } = useValues(panelLogic)

    if (!experimentsState || experimentsState.selectedExperimentId === null) {
        return null
    }

    const { selectedExperimentId, addVariantAvailable, saveResult } = experimentsState
    const isNew = selectedExperimentId === 'new'

    return (
        <ExperimentEditorProvider>
            <Form
                logic={panelExperimentsLogic}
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
                        data-attr="experiment-back"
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
                        dataAttr="experiment-name"
                    />
                )}
                <WebExperimentVariants
                    onAdd={
                        addVariantAvailable
                            ? () => sendExperimentsCommand({ type: 'add-experiment-variant' })
                            : undefined
                    }
                    addDataAttr="experiment-add-variant"
                    onSelect={(variant) => sendExperimentsCommand({ type: 'select-experiment-variant', variant })}
                    hint="Open a variant to show it on the page."
                />
                <Separator />
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="outline" onClick={() => selectExperiment(null)} data-attr="experiment-cancel">
                        Cancel
                    </Button>
                    <Button variant="primary" type="submit" loading={saving} data-attr="experiment-save">
                        {isNew ? 'Save as draft' : 'Save experiment'}
                    </Button>
                </div>
            </Form>
        </ExperimentEditorProvider>
    )
}
