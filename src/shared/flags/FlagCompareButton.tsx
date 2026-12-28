import { IconCamera } from '@posthog/icons'
import { Button } from '@posthog/quill'

export interface FlagCompareButtonProps {
    comparing: boolean
    disabledReason: string | null
    onCompare: () => void
    dataAttr: string
}

export function FlagCompareButton({
    comparing,
    disabledReason,
    onCompare,
    dataAttr,
}: FlagCompareButtonProps): JSX.Element {
    return (
        <Button
            size="icon-sm"
            variant="outline"
            aria-label="Compare the page with this flag off and on"
            onClick={onCompare}
            loading={comparing}
            disabledReason={comparing ? null : disabledReason}
            tooltip="Compare the page with this flag off and on"
            data-attr={dataAttr}
        >
            <IconCamera />
        </Button>
    )
}
