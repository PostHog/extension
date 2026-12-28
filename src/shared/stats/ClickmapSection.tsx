import type { ReactNode } from 'react'

import { IconRefresh } from '@posthog/icons'
import { Button, Kbd, Spinner, Switch, Text, Tooltip, TooltipContent, TooltipTrigger } from '@posthog/quill'

interface ClickmapSectionProps {
    enabled: boolean
    onToggle: (enabled: boolean) => void
    loading: boolean
    loadingPage?: boolean
    processingProgress: { processed: number; total: number } | null
    matchLinksByHref: boolean
    onMatchLinksChange: (enabled: boolean) => void
    countedElements: { text: string; tagName: string; count: number }[]
    clickCount: number
    canLoadMoreElementStats: boolean
    loadedElementStatsCount: number
    loadingAllElementStats: boolean
    onToggleLoadAll: () => void
    onSelect: (index: number) => void
    onHighlight: (index: number | null) => void
    toggleDataAttr?: string
    loadAllDataAttr?: string
    children?: ReactNode
}

export function ClickmapSection({
    enabled,
    onToggle,
    loading,
    loadingPage,
    processingProgress,
    matchLinksByHref,
    onMatchLinksChange,
    countedElements,
    clickCount,
    canLoadMoreElementStats,
    loadedElementStatsCount,
    loadingAllElementStats,
    onToggleLoadAll,
    onSelect,
    onHighlight,
    toggleDataAttr,
    loadAllDataAttr,
    children,
}: ClickmapSectionProps): JSX.Element {
    const busy = loading || !!processingProgress
    return (
        <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-3">
            <Switch checked={enabled} onCheckedChange={onToggle} data-attr={toggleDataAttr}>
                <span className="flex items-center gap-2 font-semibold">
                    Clickmaps (autocapture) {busy && <Spinner />}
                </span>
            </Switch>
            {enabled && (
                <>
                    <Text size="xs" variant="muted">
                        Clickmaps use autocapture events. They match clicks to the elements on this page. Hold{' '}
                        <Kbd>Shift</Kbd> to interact with the page under the clickmap.
                    </Text>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            data-attr={loadAllDataAttr}
                            onClick={onToggleLoadAll}
                            // A loading button is disabled, but the user needs to be able to stop the run.
                            loading={loadingPage && !loadingAllElementStats}
                            disabledReason={
                                canLoadMoreElementStats || loadingAllElementStats
                                    ? undefined
                                    : 'All elements in this date range are loaded'
                            }
                            tooltip={
                                loadingAllElementStats
                                    ? 'Stop after the page being loaded now. What loaded so far stays on the heatmap.'
                                    : 'Loads page after page of click data. A long date range or a busy site can take a while and may need more than one run.'
                            }
                        >
                            {loadingAllElementStats ? <Spinner /> : <IconRefresh />}
                            {loadingAllElementStats ? 'Stop loading' : 'Load all'}
                        </Button>
                        <Tooltip>
                            <TooltipTrigger render={<span className="inline-flex" />}>
                                <Switch size="sm" checked={matchLinksByHref} onCheckedChange={onMatchLinksChange}>
                                    Match links by their target URL
                                </Switch>
                            </TooltipTrigger>
                            <TooltipContent>
                                Matching links by their target URL can exclude clicks from the heatmap if the URL is too
                                specific.
                            </TooltipContent>
                        </Tooltip>
                    </div>
                    <Text size="xs" translate="no">
                        {countedElements.length} elements / {clickCount} clicks
                        {processingProgress ? (
                            <span className="text-muted-foreground">
                                {' '}
                                (processing {processingProgress.processed.toLocaleString()}/
                                {processingProgress.total.toLocaleString()})
                            </span>
                        ) : loading && !loadingPage ? (
                            ' (processing…)'
                        ) : null}
                    </Text>
                    {canLoadMoreElementStats && loadedElementStatsCount > 0 && (
                        <Text size="xs" variant="muted">
                            Showing the top {loadedElementStatsCount.toLocaleString()} element groups by click count.{' '}
                            {loadingPage || loadingAllElementStats
                                ? 'Loading the rest automatically…'
                                : 'Load all to include the whole date range.'}
                        </Text>
                    )}
                    {children}
                    <div className="flex min-w-0 flex-col">
                        {countedElements.length === 0 ? (
                            <Text size="xs" variant="muted">
                                {busy ? 'Loading clicks…' : 'No clicked elements found.'}
                            </Text>
                        ) : (
                            countedElements.map(({ text, tagName, count }, index) => (
                                <Button
                                    key={index}
                                    left
                                    size="row"
                                    onClick={() => onSelect(index)}
                                    onMouseEnter={() => onHighlight(index)}
                                    onMouseLeave={() => onHighlight(null)}
                                    onFocus={() => onHighlight(index)}
                                    onBlur={() => onHighlight(null)}
                                >
                                    <span className="flex min-w-0 flex-1 justify-between gap-2 text-xs" translate="no">
                                        <span className="truncate">
                                            {index + 1}. {text || <code>&lt;{tagName}&gt;</code>}
                                        </span>
                                        <span className="shrink-0 tabular-nums">{count} clicks</span>
                                    </span>
                                </Button>
                            ))
                        )}
                    </div>
                </>
            )}
        </div>
    )
}
