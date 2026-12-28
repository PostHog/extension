import { IconMagicWand, IconTarget, IconX } from '@posthog/icons'
import { Button, Input, Switch, Text } from '@posthog/quill'

import type { CommonFilters } from '~/lib/components/heatmaps/types'
import { HeatmapVariantPicker, type HeatmapVariantPickerProps } from '~/shared/elements/HeatmapVariantPicker'

import { HeatmapDateFilter } from './HeatmapDateFilter'

interface HeatmapFilterBarProps {
    wildcardHref: string
    wildcardHrefTooSpecific: boolean
    wildcardHrefEndsWithSlash: boolean
    autoWildcardEnabled: boolean
    onChangeUrl: (href: string) => void
    onAddWildcards: () => void
    onChangeAutoWildcard: (enabled: boolean) => void
    commonFilters: CommonFilters
    onChangeFilters: (filters: CommonFilters) => void
    variants: HeatmapVariantPickerProps
    areaSelectionActive: boolean
    onToggleArea: () => void
    areaFilter: { selector: string | null; tagName: string } | null
    onClearArea: () => void
    areaDataAttr: string
    wildcardDataAttr?: string
}

export function HeatmapFilterBar({
    wildcardHref,
    wildcardHrefTooSpecific,
    wildcardHrefEndsWithSlash,
    autoWildcardEnabled,
    onChangeUrl,
    onAddWildcards,
    onChangeAutoWildcard,
    commonFilters,
    onChangeFilters,
    variants,
    areaSelectionActive,
    onToggleArea,
    areaFilter,
    onClearArea,
    areaDataAttr,
    wildcardDataAttr,
}: HeatmapFilterBarProps): JSX.Element {
    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className="flex gap-1">
                <Input
                    aria-label="Heatmap URL"
                    className="min-w-0 flex-1"
                    size="sm"
                    value={wildcardHref}
                    onChange={(event) => onChangeUrl(event.target.value)}
                />
                <Button
                    size="icon"
                    variant={autoWildcardEnabled ? 'primary' : 'outline'}
                    aria-label="Add wildcards to the URL"
                    tooltip={
                        <>
                            Use <code>*</code> to match any characters in the URL. For example,{' '}
                            <code>https://example.com/*</code> matches <code>https://example.com/page</code> and{' '}
                            <code>https://example.com/page/1</code>. Click to add wildcards where they make sense.
                        </>
                    }
                    onClick={onAddWildcards}
                    data-attr={wildcardDataAttr}
                >
                    <IconMagicWand />
                </Button>
            </div>
            <Switch size="sm" checked={autoWildcardEnabled} onCheckedChange={onChangeAutoWildcard}>
                Add wildcards when you go to another page
            </Switch>
            {wildcardHrefTooSpecific && (
                <Text size="xs" variant="muted">
                    {wildcardHrefEndsWithSlash ? (
                        <>
                            A trailing slash matches only URLs that end there, so deeper pages and query strings drop
                            out. Use <code>*</code> to include them.
                        </>
                    ) : (
                        <>
                            This URL is specific, so it matches less data. Use <code>*</code> as a wildcard to match
                            more.
                        </>
                    )}
                </Text>
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <HeatmapDateFilter filters={commonFilters} onChange={onChangeFilters} />
                <HeatmapVariantPicker {...variants} />
                <Button
                    variant="outline"
                    aria-pressed={areaSelectionActive}
                    data-attr={areaDataAttr}
                    onClick={onToggleArea}
                    tooltip="Limit the heatmap and clickmap to one part of the page. Click this, then click an area on the page. Press ↑ or ↓ to grow or shrink the area, and Esc to cancel. Fixed or sticky elements only count if the area is also fixed or sticky."
                >
                    <IconTarget />
                    <span>{areaSelectionActive ? 'Click an area of the page…' : 'Filter to area'}</span>
                </Button>
            </div>
            {areaFilter && !areaSelectionActive && (
                <div className="flex min-w-0 items-center gap-2">
                    <Text size="xs" variant="muted" className="shrink-0">
                        Filtered to
                    </Text>
                    <Button
                        size="sm"
                        variant="outline"
                        className="min-w-0"
                        aria-label="Clear area filter"
                        onClick={onClearArea}
                        tooltip={
                            areaFilter.selector ??
                            'No unique selector could be derived for this element, so the clickmap is filtered client-side only and may be limited to the loaded data.'
                        }
                    >
                        <span className="truncate font-mono" translate="no">
                            {areaFilter.selector ?? `<${areaFilter.tagName}>`}
                        </span>
                        <IconX data-icon="inline-end" />
                    </Button>
                </div>
            )}
        </div>
    )
}
