import type { WebVitalsMetric, WebVitalsMetricBand } from '~/types'

export const METRIC_DESCRIPTION: Record<WebVitalsMetric, string> = {
    INP: 'Measures the time it takes for the user to interact with the page and for the page to respond to the interaction. Lower is better.',
    LCP: 'Measures how long it takes for the main content of a page to appear on screen. Lower is better.',
    FCP: 'Measures how long it takes for the initial text, non-white background, and non-white text to appear on screen. Lower is better.',
    CLS: 'Measures how much the layout of a page shifts around as content loads. Lower is better.',
}

export const GRADE_PER_BAND: Record<WebVitalsMetricBand, string> = {
    good: 'Great',
    needs_improvements: 'Needs Improvement',
    poor: 'Poor',
}

export const WEB_VITALS_THRESHOLDS: Record<WebVitalsMetric, { good: number; poor: number; end: number }> = {
    INP: { good: 200, poor: 500, end: 500 * 1.2 },
    LCP: { good: 2500, poor: 4000, end: 4000 * 1.2 },
    CLS: { good: 0.1, poor: 0.25, end: 0.25 * 1.2 },
    FCP: { good: 1800, poor: 3000, end: 3000 * 1.2 },
}

export const getMetricBand = (value: number | undefined, metric: WebVitalsMetric): WebVitalsMetricBand | 'none' => {
    const threshold = WEB_VITALS_THRESHOLDS[metric]

    if (value === undefined) {
        return 'none'
    }

    if (value <= threshold.good) {
        return 'good'
    }

    if (value <= threshold.poor) {
        return 'needs_improvements'
    }

    return 'poor'
}

type ValueWithUnit = { value: string | undefined; unit: 's' | 'ms' | undefined }
export const getValueWithUnit = (value: number | undefined, tab: WebVitalsMetric): ValueWithUnit => {
    if (value === undefined) {
        return { value: undefined, unit: undefined }
    }

    const inSeconds = tab !== 'CLS'
    if (inSeconds) {
        return value < 1000 ? { value: value.toFixed(0), unit: 'ms' } : { value: (value / 1000).toFixed(2), unit: 's' }
    }

    return { value: value.toFixed(2), unit: undefined }
}
