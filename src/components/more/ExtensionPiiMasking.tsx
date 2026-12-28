import { useActions, useValues } from 'kea'

import {
    Callout,
    CalloutContent,
    CalloutDescription,
    Heading,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Switch,
} from '@posthog/quill'

import { extensionMoreLogic } from '~/logics/panel/extensionMoreLogic'
import { MaskingColor } from '~/shared/bar/MaskingColor'
import { PII_MASKING_PRESET_COLORS } from '~/shared/bar/piiMaskingStyles'

export function ExtensionPiiMasking(): JSX.Element {
    const { moreState } = useValues(extensionMoreLogic)
    const { setPiiMasking, sendMoreCommand } = useActions(extensionMoreLogic)
    const enabled = !!moreState?.piiMaskingEnabled

    return (
        <section className="flex flex-col gap-2">
            <Heading size="sm" render={<h4 />}>
                PII masking
            </Heading>
            <Switch
                checked={enabled}
                disabledReason={moreState ? null : 'Connecting to the page…'}
                onCheckedChange={setPiiMasking}
                data-attr="toolbar-extension-pii-masking"
            >
                Hide PII on this page
            </Switch>
            {enabled && moreState && (
                <Select<string>
                    items={PII_MASKING_PRESET_COLORS}
                    value={moreState.piiMaskingColor}
                    onValueChange={(color) => {
                        if (color !== null) {
                            sendMoreCommand({ type: 'set-pii-masking-color', color })
                        }
                    }}
                >
                    <SelectTrigger
                        className="w-full"
                        aria-label="PII masking color"
                        data-attr="toolbar-extension-pii-masking-color"
                    >
                        <MaskingColor color={moreState.piiMaskingColor} />
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {PII_MASKING_PRESET_COLORS.map(({ label, value }) => (
                            <SelectItem key={value} value={value}>
                                <MaskingColor color={value} />
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
            {moreState?.piiWarnings.map((warning) => (
                <Callout key={warning} tone="warning" role="alert">
                    <CalloutContent>
                        <CalloutDescription>{warning}</CalloutDescription>
                    </CalloutContent>
                </Callout>
            ))}
            <p className="m-0 text-xs text-muted-foreground">
                Shows on the page which text and elements session recordings mask.
            </p>
        </section>
    )
}
