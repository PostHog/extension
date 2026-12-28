import { useId, useState } from 'react'

import { IconPlus } from '@posthog/icons'
import {
    Accordion,
    AccordionItem,
    AccordionContent,
    Button,
    Field,
    FieldLabel,
    Heading,
    Input,
    Text,
} from '@posthog/quill'

import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'
import { WebExperimentTransformField } from '~/shared/experiments/WebExperimentTransformField'
import { WebExperimentTransformHeader } from '~/shared/experiments/WebExperimentTransformHeader'
import { WebExperimentVariantUrlCondition } from '~/shared/experiments/WebExperimentVariantUrlCondition'

interface WebExperimentVariantProps {
    variant: string
}

export function WebExperimentVariant({ variant }: WebExperimentVariantProps): JSX.Element {
    const { variants, selectedExperimentId, renameVariant, addTransformation } = useWebExperimentEditor()
    const [localTentativeValue, setLocalTentativeValue] = useState(variant)
    const transforms = variants[variant]?.transforms ?? []
    const keyId = useId()
    return (
        <div className="flex flex-col gap-3">
            {selectedExperimentId === 'new' && variants[variant]?.is_new && (
                <Field>
                    <FieldLabel htmlFor={keyId}>Variant key</FieldLabel>
                    <Input
                        id={keyId}
                        value={localTentativeValue}
                        onChange={(event) => setLocalTentativeValue(event.target.value)}
                        onBlur={(e) => {
                            e.stopPropagation()
                            if (localTentativeValue !== variant && !renameVariant(variant, localTentativeValue)) {
                                setLocalTentativeValue(variant)
                            }
                        }}
                        placeholder='Example: "test-1"'
                    />
                </Field>
            )}
            <WebExperimentVariantUrlCondition variant={variant} />
            <div className="flex flex-wrap items-center justify-between gap-1">
                <Heading className="m-0" size="sm">
                    Transformations
                </Heading>
                <Button
                    variant="outline"
                    onClick={(e) => {
                        e.stopPropagation()
                        addTransformation(variant)
                    }}
                >
                    <IconPlus />
                    Add transformation
                </Button>
            </div>
            {transforms.length > 0 ? (
                <Accordion defaultValue={transforms.length === 1 ? [0] : []}>
                    {transforms.map((transform, transformIndex) => (
                        <AccordionItem key={transformIndex} value={transformIndex}>
                            <WebExperimentTransformHeader
                                variant={variant}
                                transformIndex={transformIndex}
                                transform={transform}
                            />
                            <AccordionContent>
                                <WebExperimentTransformField
                                    variant={variant}
                                    transformIndex={transformIndex}
                                    transform={transform}
                                />
                            </AccordionContent>
                        </AccordionItem>
                    ))}
                </Accordion>
            ) : (
                <Text size="xs" variant="muted" className="m-0">
                    This experiment variant doesn't modify any elements.
                </Text>
            )}
        </div>
    )
}
