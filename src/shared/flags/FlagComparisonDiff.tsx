import {
    Badge,
    Button,
    Callout,
    CalloutContent,
    CalloutDescription,
    CalloutIcon,
    Card,
    Slider,
    Switch,
    ToggleGroup,
    ToggleGroupItem,
} from '@posthog/quill'

import { type ComparisonMode, useImageDiff } from '~/lib/components/VisualImageDiffViewer/useImageDiff'
import { ToolbarDialog } from '~/shared/ToolbarDialog'

import type { FlagComparisonCapture } from './flagComparisonLogic'

export interface FlagComparisonDiffProps {
    before: FlagComparisonCapture
    after: FlagComparisonCapture
    /** More than one capture with the flag on means a multivariate flag, so the diff shows a variant picker. */
    onCaptures: FlagComparisonCapture[]
    identical: boolean
    onAfterValueChange: (value: string) => void
    /** Leave both out to let the viewer keep its own mode. */
    mode?: ComparisonMode
    onModeChange?: (mode: ComparisonMode) => void
}

export function FlagComparisonDiff({
    before,
    after,
    onCaptures,
    identical,
    onAfterValueChange,
    mode,
    onModeChange,
}: FlagComparisonDiffProps): JSX.Element {
    const {
        body,
        isSmallImage,
        mode: activeMode,
        setMode,
        comparisonModes,
        flicker,
        setFlicker,
        blendPercentage,
        setBlendPercentage,
        zoomedImage,
        closeZoom,
    } = useImageDiff(
        {
            baselineUrl: before.url,
            currentUrl: after.url,
            diffUrl: null,
            diffPercentage: null,
            result: after.sameAsOff ? 'unchanged' : 'changed',
            baselineWidth: before.width,
            baselineHeight: before.height,
            currentWidth: after.width,
            currentHeight: after.height,
            imageWidth: after.width,
            imageHeight: after.height,
            mode,
            onModeChange,
        },
        Button
    )

    return (
        <div className="flex min-w-0 flex-col gap-2">
            {onCaptures.length > 1 && (
                <ToggleGroup
                    aria-label="Flag variant"
                    size="sm"
                    className="max-w-full flex-wrap"
                    value={[String(after.value)]}
                    onValueChange={([value]) => {
                        if (value !== undefined) {
                            onAfterValueChange(value)
                        }
                    }}
                >
                    {onCaptures.map((capture) => (
                        <ToggleGroupItem
                            key={String(capture.value)}
                            value={String(capture.value)}
                            data-attr="toolbar-flag-comparison-variant"
                            className="max-w-full"
                        >
                            <span className="truncate" translate="no">
                                {capture.label}
                            </span>
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            )}
            {identical && (
                <Callout tone="info">
                    <CalloutIcon />
                    <CalloutContent>
                        <CalloutDescription>
                            The page didn't change. It may only read flags when it loads.
                        </CalloutDescription>
                    </CalloutContent>
                </Callout>
            )}
            <Card size="sm" className="@container/image-diff min-w-0 gap-0 pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={after.sameAsOff ? 'success' : 'warning'}>
                            {after.sameAsOff ? 'Unchanged' : 'Changed'}
                        </Badge>
                        {isSmallImage && <Badge variant="info">Enlarged 2x for review</Badge>}
                    </div>
                    <ToggleGroup
                        aria-label="Comparison mode"
                        size="sm"
                        className="flex-wrap"
                        value={[activeMode]}
                        onValueChange={([value]) => {
                            const nextMode = comparisonModes.find((option) => option.value === value)
                            if (nextMode) {
                                setMode(nextMode.value)
                            }
                        }}
                    >
                        {comparisonModes.map((option) => (
                            <ToggleGroupItem key={option.value} value={option.value} data-attr={option['data-attr']}>
                                {option.label}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                    {activeMode === 'split' && (
                        <Switch size="sm" checked={flicker} onCheckedChange={setFlicker}>
                            Flicker
                        </Switch>
                    )}
                    {activeMode === 'blend' && (
                        <div className="flex min-w-0 basis-60 flex-1 items-center gap-3 text-xs text-muted-foreground">
                            <span className="whitespace-nowrap">Before → After</span>
                            <Slider
                                aria-label="Before to after"
                                className="min-w-0 flex-1"
                                value={[blendPercentage]}
                                onValueChange={(value) =>
                                    setBlendPercentage(typeof value === 'number' ? value : value[0])
                                }
                                min={0}
                                max={100}
                                step={1}
                            />
                            <span className="w-10 text-right tabular-nums">{blendPercentage}%</span>
                        </div>
                    )}
                </div>
                {body}
            </Card>
            <ToolbarDialog open={!!zoomedImage} title={zoomedImage?.label} size="full" onClose={closeZoom}>
                <div
                    data-attr="visual-review-zoomed-image"
                    className="flex h-[calc(100dvh-10rem)] min-h-0 items-center justify-center"
                >
                    {zoomedImage && (
                        <img src={zoomedImage.url} alt={zoomedImage.label} className="h-full w-full object-contain" />
                    )}
                </div>
            </ToolbarDialog>
        </div>
    )
}
