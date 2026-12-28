import type { HeatmapFilters } from '~/lib/components/heatmaps/types'
import type { DateMappingOption } from '~/types'

export const DEFAULT_HEATMAP_FILTERS: HeatmapFilters = {
    enabled: true,
    type: 'click',
    viewportAccuracy: 0.9,
    aggregation: 'total_count',
}

export const DEFAULT_HEATMAP_HEIGHT = 800

export const calculateViewportRange = (
    heatmapFilters: HeatmapFilters,
    windowWidth: number
): { max: number; min: number } => {
    const viewportAccuracy = heatmapFilters.viewportAccuracy ?? 0.2
    const extraPixels = windowWidth - windowWidth * viewportAccuracy

    const minWidth = Math.max(0, windowWidth - extraPixels)
    const maxWidth = windowWidth + extraPixels

    return {
        min: Math.round(minWidth),
        max: Math.round(maxWidth),
    }
}

export const heatmapDateOptions: DateMappingOption[] = [
    { key: 'Today', values: ['dStart'] },
    { key: 'Yesterday', values: ['-1dStart', '-1dEnd'] },
    { key: 'Last hour', values: ['-1h'] },
    { key: 'Last 24 hours', values: ['-24h'] },
    { key: 'Last 48 hours', values: ['-48h'], inactive: true },
    { key: 'Last 7 days', values: ['-7d'] },
    { key: 'Last 14 days', values: ['-14d'] },
    { key: 'Last 30 days', values: ['-30d'] },
    { key: 'Last 90 days', values: ['-90d'] },
    { key: 'Last week', values: ['-1wStart', '-1wEnd'] },
    { key: 'Last month', values: ['-1mStart', '-1mEnd'] },
    { key: 'This week', values: ['wStart'] },
]
