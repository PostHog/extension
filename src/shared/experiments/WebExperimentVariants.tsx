import { IconPlus } from '@posthog/icons'
import { Accordion, AccordionItem, AccordionContent, Button, Heading, Text } from '@posthog/quill'

import { useWebExperimentEditor } from './webExperimentEditorContext'
import { WebExperimentVariant } from './WebExperimentVariant'
import { WebExperimentVariantHeader } from './WebExperimentVariantHeader'

interface WebExperimentVariantsProps {
    onSelect: (variant: string | null) => void
    onAdd?: () => void
    addDataAttr?: string
    hint?: string
}

const byControlFirst = (a: string, b: string): number =>
    a === 'control' ? -1 : b === 'control' ? 1 : a.localeCompare(b)

export function WebExperimentVariants({ onSelect, onAdd, addDataAttr, hint }: WebExperimentVariantsProps): JSX.Element {
    const { variants, selectedVariant } = useWebExperimentEditor()
    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Heading size="sm" className="m-0">
                    Variants
                </Heading>
                {onAdd && (
                    <Button variant="outline" onClick={() => onAdd()} data-attr={addDataAttr}>
                        <IconPlus />
                        Add variant
                    </Button>
                )}
            </div>
            {hint && (
                <Text size="xs" variant="muted" className="m-0">
                    {hint}
                </Text>
            )}
            <Accordion
                value={selectedVariant ? [selectedVariant] : []}
                onValueChange={([variant]) => onSelect(variant ?? null)}
            >
                {Object.keys(variants)
                    .sort(byControlFirst)
                    .map((variant) => (
                        <AccordionItem key={variant} value={variant}>
                            <WebExperimentVariantHeader variant={variant} />
                            <AccordionContent>
                                {variant === 'control' ? (
                                    <Text size="xs" variant="muted" className="m-0">
                                        The control variant is your page in its original state.
                                    </Text>
                                ) : (
                                    <WebExperimentVariant variant={variant} />
                                )}
                            </AccordionContent>
                        </AccordionItem>
                    ))}
            </Accordion>
        </div>
    )
}
