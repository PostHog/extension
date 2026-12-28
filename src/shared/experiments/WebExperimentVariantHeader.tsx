import { IconTrash } from '@posthog/icons'
import { AccordionTrigger, Badge, Button } from '@posthog/quill'

import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'

interface WebExperimentVariantHeaderProps {
    variant: string
}

export function WebExperimentVariantHeader({ variant }: WebExperimentVariantHeaderProps): JSX.Element {
    const { variants, removeVariantAvailable, selectedVariant, removeVariant } = useWebExperimentEditor()
    return (
        <div className="flex items-center gap-1 pe-1">
            <div className="min-w-0 flex-1">
                <AccordionTrigger className="min-w-0 items-center gap-1 [&>span]:min-w-0">
                    <span className="flex flex-wrap items-center gap-1">
                        <span className="break-all">{variant}</span>
                        {selectedVariant === variant && <Badge variant="success">Currently applied</Badge>}
                        <Badge>{`Rollout: ${variants[variant]?.rollout_percentage ?? 0} %`}</Badge>
                    </span>
                </AccordionTrigger>
            </div>
            {removeVariantAvailable && variant !== 'control' && (
                <Button
                    size="icon"
                    aria-label={`Remove variant ${variant}`}
                    tooltip={`Remove variant ${variant}`}
                    onClick={() => removeVariant(variant)}
                >
                    <IconTrash className="text-destructive-foreground" />
                </Button>
            )}
        </div>
    )
}
