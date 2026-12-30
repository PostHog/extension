import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { internalPosthog } from '~/lib/internalPosthog'

// pinned: sent as the `tool` property of `PAGE_TOOL_USED`
type PageToolKey =
    | 'heatmap'
    | 'inspect'
    | 'save-heatmap'
    | 'heatmap-variant-filter'
    | 'actions'
    | 'create-action'
    | 'save-action'
    | 'flags'
    | 'override-flag'
    | 'compare-flag'
    | 'clear-flag-overrides'
    | 'impersonate-flags'
    | 'events'
    | 'export-events'
    | 'web-vitals'
    | 'experiments'
    | 'create-experiment'
    | 'save-experiment'
    | 'more'
    | 'pii-masking'
    | 'screenshot-for-event'
    | 'view-session-recording'

export function capturePageToolUsed(tool: PageToolKey, properties?: Record<string, unknown>): void {
    internalPosthog.capture(ANALYTICS_EVENTS.PAGE_TOOL_USED, { tool, ...properties })
}

const FLAG_COMPARISON_EVENTS = {
    started: ANALYTICS_EVENTS.FLAG_COMPARISON_STARTED,
    completed: ANALYTICS_EVENTS.FLAG_COMPARISON_COMPLETED,
    failed: ANALYTICS_EVENTS.FLAG_COMPARISON_FAILED,
} as const

/** The page's copy of `internalPosthog` never sends, so the panel reports the comparison the page ran. */
export function captureFlagComparison(
    stage: keyof typeof FLAG_COMPARISON_EVENTS,
    properties: Record<string, unknown>
): void {
    internalPosthog.capture(FLAG_COMPARISON_EVENTS[stage], { ...properties, source: 'extension' })
}
