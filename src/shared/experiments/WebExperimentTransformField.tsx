import { useId } from 'react'

import { IconCursorClick } from '@posthog/icons'
import {
    Button,
    Field,
    FieldLabel,
    FieldDescription,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Textarea,
} from '@posthog/quill'

import { ElementSelectorButtonTypes, ElementSelectorType } from '~/shared/experiments/elementSelectorTypes'
import { htmlSanitizationWouldStrip, styleSanitizationWouldStrip } from '~/shared/experiments/sanitize'
import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'
import { WebExperimentTransform } from '~/shared/types'

const elementOptions = Object.entries(ElementSelectorButtonTypes).map(([value, label]) => ({
    value: value as ElementSelectorType,
    label,
}))

interface WebExperimentTransformFieldProps {
    variant: string
    transformIndex: number
    transform: WebExperimentTransform
}

export function WebExperimentTransformField({
    variant,
    transformIndex,
    transform,
}: WebExperimentTransformFieldProps): JSX.Element {
    const {
        inspectingElement,
        selectedVariant,
        selectedElementType,
        selectElementType,
        inspectForTransformation,
        setTransformationField,
    } = useWebExperimentEditor()
    const isInspecting = inspectingElement === transformIndex && selectedVariant === variant

    const htmlId = useId()
    const cssId = useId()
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    variant={isInspecting ? 'primary' : 'outline'}
                    aria-pressed={isInspecting}
                    onClick={() => inspectForTransformation(variant, isInspecting ? null : transformIndex)}
                >
                    <IconCursorClick />
                    {isInspecting ? 'Selecting…' : 'Select element'}
                </Button>
                <Select<ElementSelectorType>
                    modal={false}
                    items={elementOptions}
                    value={selectedElementType}
                    onValueChange={(value) => {
                        if (value !== null) {
                            selectElementType(value)
                        }
                    }}
                >
                    <SelectTrigger aria-label="Select element type">
                        <SelectValue placeholder="Select element type" />
                    </SelectTrigger>
                    <SelectContent>
                        {elementOptions.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            {transform.selector && (
                <>
                    <Field>
                        <FieldLabel htmlFor={htmlId}>Inner HTML</FieldLabel>
                        <Textarea
                            id={htmlId}
                            onChange={(event) =>
                                setTransformationField(variant, transformIndex, 'html', event.target.value)
                            }
                            value={transform.html ?? ''}
                            className="max-h-44 font-mono"
                        />
                        {htmlSanitizationWouldStrip(transform.html) && (
                            <FieldDescription>
                                Some markup will be removed when applied (scripts, event handlers, inline styles).
                            </FieldDescription>
                        )}
                    </Field>
                    <Field>
                        <FieldLabel htmlFor={cssId}>CSS</FieldLabel>
                        <Textarea
                            id={cssId}
                            onChange={(event) =>
                                setTransformationField(variant, transformIndex, 'css', event.target.value)
                            }
                            value={transform.css ?? ''}
                            className="max-h-44 font-mono"
                        />
                        {styleSanitizationWouldStrip(transform.css) && (
                            <FieldDescription>
                                Some declarations will be removed when applied (url(), image-set, paint).
                            </FieldDescription>
                        )}
                    </Field>
                </>
            )}
        </div>
    )
}
