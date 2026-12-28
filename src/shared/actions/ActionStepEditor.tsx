import { IconPencil, IconSearch, IconTrash } from '@posthog/icons'
import { Badge, Button, Heading } from '@posthog/quill'

import { StepField } from '~/shared/actions/StepField'
import { SelectorQualityWarning } from '~/shared/elements/SelectorQualityWarning'
import { ActionStepForm } from '~/shared/types'

interface ActionStepEditorProps {
    step: ActionStepForm
    index: number
    /** True while the user picks this step's element on the page. */
    inspecting: boolean
    onInspect: () => void
    onEditSelector: () => void
    onRemove: () => void
}

/** One element of an action form. Render it inside the form's `Group name={['steps', index]}`. */
export function ActionStepEditor({
    step,
    index,
    inspecting,
    onInspect,
    onEditSelector,
    onRemove,
}: ActionStepEditorProps): JSX.Element {
    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Heading size="sm" className="m-0">
                    {`${index > 0 ? 'OR ' : ''}Element #${index + 1}`}
                </Heading>
                <Button onClick={onRemove}>
                    <IconTrash />
                    Remove
                </Button>
            </div>

            <div className="action-inspect">
                <Button
                    variant={inspecting ? 'primary' : 'outline'}
                    aria-pressed={inspecting}
                    onClick={(e) => {
                        e.stopPropagation()
                        onInspect()
                    }}
                >
                    <IconSearch />
                    {step?.event === '$autocapture' ? 'Change element' : 'Select element'}
                </Button>
            </div>

            {step?.event === '$autocapture' || inspecting ? (
                <>
                    <StepField
                        step={step}
                        item="selector"
                        label="Selector"
                        caption="CSS selector that uniquely identifies your element"
                    />
                    <SelectorQualityWarning selector={step?.selector} />
                    <div className="flex justify-end">
                        <Button
                            variant="outline"
                            onClick={(e) => {
                                e.stopPropagation()
                                onEditSelector()
                            }}
                        >
                            <IconPencil />
                            Edit the selector
                        </Button>
                    </div>
                    <StepField
                        step={step}
                        item="href"
                        label="Link target"
                        caption={
                            <>
                                If your element is a link, the location that the link opens (<code>href</code> tag)
                            </>
                        }
                    />
                    <Badge variant="info">AND</Badge>
                    <StepField step={step} item="text" label="Text" caption="Text content inside your element" />
                    <Badge variant="info">AND</Badge>
                    <StepField
                        step={step}
                        item="url"
                        label="Page URL"
                        caption="Elements will match only when triggered from the URL."
                    />
                </>
            ) : null}
        </>
    )
}
