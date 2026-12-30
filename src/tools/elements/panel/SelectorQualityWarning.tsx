import { IconWarning } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription, CalloutTitle, Text } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { checkSelectorFragilityCached } from '~/tools/elements/selectorQuality'

interface SelectorQualityWarningProps {
    selector?: string | null
    compact?: boolean
}

export function SelectorQualityWarning({ selector, compact = false }: SelectorQualityWarningProps): JSX.Element | null {
    const result = checkSelectorFragilityCached(selector)

    if (!result.isFragile) {
        return null
    }

    if (compact) {
        return (
            <Text size="xs" className="wrap-anywhere">
                <IconWarning className="mr-1 inline size-3.5 text-warning-foreground" />
                {result.reason} <code>{result.fragileSelector}</code>. Add a <code>data-*</code> attribute for stable
                tracking.
            </Text>
        )
    }

    return (
        <Callout tone="warning">
            <CalloutContent>
                <CalloutTitle>Fragile selector</CalloutTitle>
                <CalloutDescription className="wrap-anywhere">
                    {result.reason} <code>{result.fragileSelector}</code>. Add a <code>data-*</code> attribute such as{' '}
                    <code>data-analytics</code> for stable tracking.{' '}
                    <Button
                        variant="link"
                        size="inline"
                        nativeButton={false}
                        render={
                            // Toolbar naming exception: PostHog's docs have the page at this address.
                            <LinkPrimitive to="https://posthog.com/docs/toolbar#2-element-filters" target="_blank" />
                        }
                    >
                        Learn more
                    </Button>
                </CalloutDescription>
            </CalloutContent>
        </Callout>
    )
}
