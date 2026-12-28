import { IconTrash } from '@posthog/icons'
import { AccordionTrigger, Button, Tooltip, TooltipContent, TooltipTrigger } from '@posthog/quill'

import { SelectorCount } from '~/shared/actions/SelectorCount'
import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'
import { WebExperimentTransform } from '~/shared/types'

import { SelectorEditor } from './SelectorEditor'

interface WebExperimentTransformHeaderProps {
    variant: string
    transformIndex: number
    transform: WebExperimentTransform
}

export function WebExperimentTransformHeader({
    variant,
    transformIndex,
    transform,
}: WebExperimentTransformHeaderProps): JSX.Element {
    const { removeTransformation } = useWebExperimentEditor()

    return (
        <div className="flex items-center gap-1 pe-1">
            <div className="min-w-0 flex-1">
                <AccordionTrigger className="min-w-0 items-center gap-1 [&>span]:min-w-0">
                    {transform.selector ? (
                        <Tooltip>
                            <TooltipTrigger render={<span className="block truncate" />}>
                                {transform.selector}
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs break-all">{transform.selector}</TooltipContent>
                        </Tooltip>
                    ) : (
                        <span className="text-muted-foreground italic">No element selected</span>
                    )}
                </AccordionTrigger>
            </div>
            {transform.selector && (
                <>
                    <SelectorCount selector={transform.selector} />
                    <SelectorEditor selector={transform.selector} variant={variant} transformIndex={transformIndex} />
                </>
            )}
            <Button
                size="icon"
                aria-label="Remove transformation"
                tooltip="Remove transformation"
                onClick={() => removeTransformation(variant, transformIndex)}
            >
                <IconTrash className="text-destructive-foreground" />
            </Button>
        </div>
    )
}
