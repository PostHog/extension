import { IconCheckCircle, IconExternal, IconWarning, IconXCircle } from '@posthog/icons'
import {
    Button,
    Callout,
    CalloutContent,
    CalloutDescription,
    CalloutIcon,
    Card,
    Heading,
    Spinner,
    Text,
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import type { WebVitalsMetrics } from '~/tools/web-vitals/page/webVitalsToolbarLogic'
import type { WebVitalsMetric } from '~/types'

import {
    GRADE_PER_BAND,
    METRIC_DESCRIPTION,
    WEB_VITALS_THRESHOLDS,
    getMetricBand,
    getValueWithUnit,
} from './webVitalsDefinitions'

// Same order as in the Web Vitals report
const ALL_METRICS: WebVitalsMetric[] = ['INP', 'LCP', 'FCP', 'CLS']

export interface WebVitalsReportProps {
    localWebVitals: WebVitalsMetrics
    remoteWebVitals: WebVitalsMetrics
    /** The path of the page the metrics belong to. */
    pathname: string
    autocaptureEnabled: boolean
    settingsUrl: string
}

export function WebVitalsReport({
    localWebVitals,
    remoteWebVitals,
    pathname,
    autocaptureEnabled,
    settingsUrl,
}: WebVitalsReportProps): JSX.Element {
    return (
        <div data-quill className="flex flex-col gap-3 text-foreground">
            {!autocaptureEnabled && (
                <Callout tone="warning">
                    <CalloutIcon />
                    <CalloutContent>
                        <CalloutDescription>
                            Web vitals are not enabled for this project so you won't see any data here. Enable it on the{' '}
                            <Button
                                variant="link"
                                size="inline"
                                render={<LinkPrimitive to={settingsUrl} target="_blank" />}
                            >
                                settings page <IconExternal data-icon="inline-end" />
                            </Button>{' '}
                            to start capturing web vitals.
                        </CalloutDescription>
                    </CalloutContent>
                </Callout>
            )}

            <Card className="gap-2 p-3">
                <MetricGroup metrics={localWebVitals} label="Metrics for the current page load" />
                <Text size="xs" variant="muted" className="m-0">
                    Not all metrics are reported on every page load. INP/CLS won't be reported until you've interacted
                    enough with the page.
                </Text>
            </Card>

            <Card className="p-3">
                <MetricGroup
                    metrics={remoteWebVitals}
                    label={
                        <>
                            <DottedTooltip title="90% of all page loads have a performance better than this value">
                                P90
                            </DottedTooltip>{' '}
                            metrics for{' '}
                            <DottedTooltip
                                title={
                                    <span>
                                        <code className="break-all">{pathname}</code> and all paths under the same
                                        result after path cleaning
                                    </span>
                                }
                            >
                                this path
                            </DottedTooltip>{' '}
                            in the last 7 days.
                        </>
                    }
                />
            </Card>
        </div>
    )
}

function MetricGroup({ metrics, label }: { metrics: WebVitalsMetrics; label: React.ReactNode }): JSX.Element {
    return (
        <section className="flex flex-col gap-2">
            <Heading size="sm" className="m-0">
                {label}
            </Heading>
            <dl className="m-0 grid grid-cols-4 gap-2">
                {ALL_METRICS.map((metric) => (
                    <MetricColumn key={metric} metric={metric} value={metrics[metric]} />
                ))}
            </dl>
        </section>
    )
}

const BAND_STYLES = {
    good: { Icon: IconCheckCircle, className: 'text-success-foreground' },
    needs_improvements: { Icon: IconWarning, className: 'text-warning-foreground' },
    poor: { Icon: IconXCircle, className: 'text-destructive-foreground' },
}

function MetricColumn({ metric, value }: { metric: WebVitalsMetric; value: number | null | undefined }): JSX.Element {
    const threshold = WEB_VITALS_THRESHOLDS[metric]
    const thresholdUnit = metric === 'CLS' ? '' : 'ms'

    return (
        <div className="flex flex-col gap-1 text-sm">
            <dt>
                <DottedTooltip
                    title={
                        <div className="flex flex-col gap-2">
                            <span>{METRIC_DESCRIPTION[metric]}</span>
                            <div>
                                <strong>Great:</strong> {threshold.good}
                                {thresholdUnit} or less <br />
                                <strong>Needs improvement:</strong> Over {threshold.good}
                                {thresholdUnit} and up to {threshold.poor}
                                {thresholdUnit} <br />
                                <strong>Poor:</strong> Over {threshold.poor}
                                {thresholdUnit}
                            </div>
                        </div>
                    }
                >
                    {metric}
                </DottedTooltip>
            </dt>
            <dd className="m-0 tabular-nums">
                <MetricValue metric={metric} value={value} />
            </dd>
        </div>
    )
}

function MetricValue({
    metric,
    value,
}: {
    metric: WebVitalsMetric
    value: number | null | undefined
}): JSX.Element | null {
    if (value === null) {
        return <span>N/A</span>
    }

    const band = getMetricBand(value, metric)
    if (band === 'none') {
        return <Spinner />
    }

    const { Icon, className } = BAND_STYLES[band]
    const { value: formatted, unit = '' } = getValueWithUnit(value, metric)
    return (
        <span className={`flex flex-wrap items-center gap-1 ${className}`}>
            <Icon className="size-4 shrink-0" aria-label={GRADE_PER_BAND[band]} role="img" />
            <span translate="no">{`${formatted}${unit}`}</span>
        </span>
    )
}

const DottedTooltip = ({ children, title }: { children: React.ReactNode; title: React.ReactNode }): JSX.Element => {
    return (
        <Tooltip>
            <TooltipTrigger
                render={
                    <Button
                        variant="link-foreground"
                        size="inline"
                        className="cursor-help underline decoration-dotted underline-offset-4"
                    />
                }
            >
                {children}
            </TooltipTrigger>
            <TooltipContent>{title}</TooltipContent>
        </Tooltip>
    )
}
