import clsx from 'clsx'
import { type ReactNode, useId } from 'react'

import { IconCode, IconExternal } from '@posthog/icons'
import { Button, FieldError, RadioGroup, RadioGroupItem, Switch, Textarea } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import type { FlagInfo } from '~/tools/flags/flagInfo'

export interface FeatureFlagRowProps {
    flag: FlagInfo
    flagUrl: string
    /** `null` while the payload editor is closed. */
    payloadDraft: string | null
    payloadError: string | null
    /** Disables every change, for example while the page applies the last one. */
    disabledReason: string | null
    onSetOverride: (value: string | boolean) => void
    onRemoveOverride: () => void
    onOpenPayloadEditor: (initialDraft: string) => void
    onPayloadDraftChange: (draft: string) => void
    onSavePayload: () => void
    onClosePayloadEditor: () => void
    actions?: ReactNode
    /** pinned: each form's `data-attr` values start with its own prefix */
    dataAttrPrefix: string
}

export function FeatureFlagRow({
    flag,
    flagUrl,
    payloadDraft,
    payloadError,
    disabledReason,
    onSetOverride,
    onRemoveOverride,
    onOpenPayloadEditor,
    onPayloadDraftChange,
    onSavePayload,
    onClosePayloadEditor,
    actions,
    dataAttrPrefix,
}: FeatureFlagRowProps): JSX.Element {
    const errorId = useId()
    const { key, value, currentValue, hasOverride, variants, payloadOverride } = flag
    const hasPayloadOverride = payloadOverride !== null && payloadOverride !== undefined

    // Choosing the value PostHog evaluates removes the override instead of pinning that value.
    const choose = (newValue: string | boolean): void => {
        if (newValue === value && hasOverride) {
            onRemoveOverride()
        } else {
            onSetOverride(newValue)
        }
    }

    return (
        <div className={clsx('flex flex-col gap-1.5 px-3 py-2', hasOverride && 'bg-fill-selected')}>
            <div className="flex items-center gap-1">
                <Button
                    variant="link-foreground"
                    size="inline"
                    className="min-w-0 flex-1 justify-start"
                    nativeButton={false}
                    render={<LinkPrimitive to={flagUrl} target="_blank" />}
                    tooltip={key}
                >
                    <span className="truncate" translate="no">
                        {key}
                    </span>
                    <IconExternal data-icon="inline-end" />
                </Button>
                <Button
                    size="icon-sm"
                    aria-label={`Edit the payload of ${key}`}
                    tooltip="Edit payload"
                    onClick={() =>
                        onOpenPayloadEditor(hasPayloadOverride ? JSON.stringify(payloadOverride, null, 2) : '')
                    }
                    disabledReason={disabledReason ?? (currentValue ? null : 'Turn the flag on to edit its payload')}
                    data-attr={`${dataAttrPrefix}-edit-payload`}
                >
                    <IconCode />
                </Button>
                {actions}
                <Switch
                    className="ml-1"
                    size="sm"
                    checked={!!currentValue}
                    aria-label={key}
                    disabledReason={disabledReason}
                    onCheckedChange={(checked) => choose(variants.length > 0 && checked ? variants[0].key : checked)}
                    data-attr={`${dataAttrPrefix}-toggle`}
                />
            </div>
            {!!currentValue && (
                <>
                    {variants.length > 0 && (
                        <RadioGroup
                            className="gap-1"
                            aria-label={`Variant for ${key}`}
                            value={typeof currentValue === 'string' ? currentValue : null}
                            onValueChange={choose}
                        >
                            {variants.map((variant) => (
                                <RadioGroupItem
                                    key={variant.key}
                                    value={variant.key}
                                    size="sm"
                                    disabledReason={disabledReason}
                                >
                                    <span className="[overflow-wrap:anywhere]" translate="no">
                                        {variant.key}
                                        {variant.name ? ` - ${variant.name}` : ''}
                                        {variant.rolloutPercentage !== null ? ` (${variant.rolloutPercentage}%)` : ''}
                                    </span>
                                </RadioGroupItem>
                            ))}
                        </RadioGroup>
                    )}
                    {payloadDraft !== null ? (
                        <div className="flex items-start gap-2">
                            <Textarea
                                className="min-w-0 flex-1 font-mono text-xs"
                                aria-label={`Payload for ${key}`}
                                aria-invalid={!!payloadError}
                                aria-describedby={payloadError ? errorId : undefined}
                                value={payloadDraft}
                                onChange={(event) => onPayloadDraftChange(event.currentTarget.value)}
                                placeholder='For example: "A string", 2500, {"key": "value"}'
                                rows={2}
                            />
                            <div className="flex flex-col gap-1">
                                <Button
                                    size="sm"
                                    variant="primary"
                                    disabledReason={disabledReason}
                                    onClick={onSavePayload}
                                    data-attr={`${dataAttrPrefix}-save-payload`}
                                >
                                    Save
                                </Button>
                                <Button size="sm" onClick={onClosePayloadEditor}>
                                    Cancel
                                </Button>
                            </div>
                        </div>
                    ) : hasPayloadOverride ? (
                        <div className="truncate font-mono text-xs text-muted-foreground" translate="no">
                            {JSON.stringify(payloadOverride)}
                        </div>
                    ) : null}
                    {payloadError && <FieldError id={errorId}>{payloadError}</FieldError>}
                </>
            )}
        </div>
    )
}
