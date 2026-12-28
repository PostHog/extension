import { ReactNode, useId, useState } from 'react'

import { IconInfo } from '@posthog/icons'
import {
    Button,
    Callout,
    CalloutContent,
    CalloutDescription,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Slider,
    Text,
    ToggleGroup,
    ToggleGroupItem,
} from '@posthog/quill'

import {
    HEATMAP_COLOR_PALETTE_OPTIONS as palettes,
    HEATMAP_TYPE_OPTIONS as types,
} from '~/lib/components/heatmaps/heatmapDataLogic'
import type {
    HeatmapFilters,
    HeatmapFixedPositionMode,
    HeatmapKind,
    ScrollDepthPosthogJsError,
} from '~/lib/components/heatmaps/types'

const scrollWarnings: Record<NonNullable<ScrollDepthPosthogJsError>, string> = {
    version: 'Scroll depth requires a newer version of posthog-js.',
    disabled:
        'Your posthog-js configuration has disable_scroll_properties enabled. Turn it off to calculate scroll depth.',
    missing: 'Scroll depth needs posthog-js on this page.',
}

function Setting({ title, help, children }: { title: string; help?: string; children: ReactNode }): JSX.Element {
    const [expanded, setExpanded] = useState(false)
    const id = useId()
    return (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex items-center gap-1">
                <Text size="xs" weight="semibold">
                    {title}
                </Text>
                {help && (
                    <Button
                        size="icon-xs"
                        aria-label={`About ${title.toLowerCase()}`}
                        tooltip={`About ${title.toLowerCase()}`}
                        aria-expanded={expanded}
                        aria-controls={expanded ? id : undefined}
                        onClick={() => setExpanded(!expanded)}
                    >
                        <IconInfo />
                    </Button>
                )}
            </div>
            {expanded && (
                <Text size="xs" variant="muted" id={id} className="order-last w-full">
                    {help}
                </Text>
            )}
            {children}
        </div>
    )
}

interface HeatmapSettingsProps {
    heatmapFilters: HeatmapFilters
    patchHeatmapFilters: (filters: Partial<HeatmapFilters>) => void
    viewportRange: { min: number; max: number }
    heatmapColorPalette: string | null
    setHeatmapColorPalette: (palette: string | null) => void
    heatmapFixedPositionMode: HeatmapFixedPositionMode
    setHeatmapFixedPositionMode: (mode: HeatmapFixedPositionMode) => void
    scrollDepthPosthogJsError: ScrollDepthPosthogJsError
}

export function HeatmapSettings({
    heatmapFilters,
    patchHeatmapFilters,
    viewportRange,
    heatmapColorPalette,
    setHeatmapColorPalette,
    heatmapFixedPositionMode,
    setHeatmapFixedPositionMode,
    scrollDepthPosthogJsError,
}: HeatmapSettingsProps): JSX.Element {
    const accuracy = heatmapFilters.viewportAccuracy ?? 0.2
    return (
        <>
            <Setting
                title="Heatmap type"
                help="Clicks, rageclicks, dead clicks and mouse moves show where people interact with the page. Scroll depth uses pageview and pageleave events to show how far down the page they scroll."
            >
                <Select<HeatmapKind>
                    modal={false}
                    items={types}
                    value={heatmapFilters.type ?? 'click'}
                    onValueChange={(type) => type && patchHeatmapFilters({ type })}
                >
                    <SelectTrigger aria-label="Heatmap type">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {types.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                {heatmapFilters.type === 'scrolldepth' && scrollDepthPosthogJsError && (
                    <Callout tone="warning">
                        <CalloutContent>
                            <CalloutDescription>{scrollWarnings[scrollDepthPosthogJsError]}</CalloutDescription>
                        </CalloutContent>
                    </Callout>
                )}
            </Setting>
            <Setting
                title="Aggregation"
                help="Total count includes every interaction. Unique visitors counts each visitor once."
            >
                <ToggleGroup
                    aria-label="Aggregation"
                    value={[heatmapFilters.aggregation ?? 'total_count']}
                    onValueChange={([aggregation]) => {
                        if (aggregation === 'total_count' || aggregation === 'unique_visitors') {
                            patchHeatmapFilters({ aggregation })
                        }
                    }}
                >
                    <ToggleGroupItem value="total_count">Total count</ToggleGroupItem>
                    <ToggleGroupItem value="unique_visitors">Unique visitors</ToggleGroupItem>
                </ToggleGroup>
            </Setting>
            <Setting
                title="Viewport accuracy"
                help="At 100%, only visitors with your exact viewport width appear in the heatmap. At 90%, the heatmap also includes viewports up to 10% narrower or wider."
            >
                <div className="flex w-full flex-wrap items-center gap-2">
                    <Slider
                        aria-label="Viewport accuracy"
                        value={[accuracy]}
                        className="min-w-20 flex-1"
                        min={0}
                        max={1}
                        step={0.01}
                        onValueChange={(value) =>
                            patchHeatmapFilters({ viewportAccuracy: typeof value === 'number' ? value : value[0] })
                        }
                    />
                    <code className="text-xs tabular-nums" translate="no">
                        {Math.round(accuracy * 100)}% ({viewportRange.min}px - {viewportRange.max}px)
                    </code>
                </div>
            </Setting>
            <Setting title="Color palette">
                <Select<string>
                    modal={false}
                    items={palettes}
                    value={heatmapColorPalette ?? 'default'}
                    onValueChange={setHeatmapColorPalette}
                >
                    <SelectTrigger aria-label="Color palette">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {palettes.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Setting>
            {heatmapFilters.type !== 'scrolldepth' && (
                <Setting
                    title="Fixed elements"
                    help="PostHog detects fixed elements such as headers and dialogs. Show their heatmap points at a fixed position, include them with scrolled data or hide them."
                >
                    <ToggleGroup
                        aria-label="Fixed elements"
                        value={[heatmapFixedPositionMode]}
                        onValueChange={([mode]) => {
                            if (mode === 'fixed' || mode === 'relative' || mode === 'hidden') {
                                setHeatmapFixedPositionMode(mode)
                            }
                        }}
                    >
                        <ToggleGroupItem value="fixed">Show fixed</ToggleGroupItem>
                        <ToggleGroupItem value="relative">Show scrolled</ToggleGroupItem>
                        <ToggleGroupItem value="hidden">Hide</ToggleGroupItem>
                    </ToggleGroup>
                </Setting>
            )}
        </>
    )
}
