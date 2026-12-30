import type { ComponentProps, ReactNode } from 'react'

import { Button, Callout, CalloutContent, CalloutDescription, Spinner, Switch, Text } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'

import { HeatmapSettings } from './HeatmapSettings'

interface HeatmapSectionProps extends ComponentProps<typeof HeatmapSettings> {
    collection: 'enabled' | 'disabled' | 'unsupported' | 'unknown'
    settingsUrl: string
    loading: boolean
    saving: boolean
    progress: { done: number; total: number } | null
    onSave: () => void
    disabledReason?: string
    toggleDataAttr?: string
    saveDataAttr: string
    children?: ReactNode
}

export function HeatmapSection({
    collection,
    settingsUrl,
    loading,
    saving,
    progress,
    onSave,
    disabledReason,
    toggleDataAttr,
    saveDataAttr,
    children,
    ...settings
}: HeatmapSectionProps): JSX.Element {
    return (
        <div className="flex flex-col gap-3">
            <Switch
                checked={!!settings.heatmapFilters.enabled}
                onCheckedChange={(enabled) => settings.patchHeatmapFilters({ enabled })}
                data-attr={toggleDataAttr}
            >
                <span className="flex items-center gap-2 font-semibold">Heatmaps {loading && <Spinner />}</span>
            </Switch>
            {settings.heatmapFilters.enabled && (
                <>
                    {(collection === 'unsupported' || collection === 'disabled') && (
                        <Callout tone="warning">
                            <CalloutContent>
                                <CalloutDescription>
                                    {collection === 'unsupported' ? (
                                        "The version of posthog-js on this page doesn't collect heatmap data."
                                    ) : (
                                        <>
                                            This page doesn't collect heatmap data. Turn it on in your posthog-js
                                            configuration or{' '}
                                            <Button
                                                variant="link"
                                                size="inline"
                                                nativeButton={false}
                                                render={<LinkPrimitive to={settingsUrl} target="_blank" />}
                                            >
                                                in your project settings
                                            </Button>
                                            .
                                        </>
                                    )}
                                </CalloutDescription>
                            </CalloutContent>
                        </Callout>
                    )}
                    <Text size="xs" variant="muted">
                        Heatmaps use pointer data sent with standard events. They might not match the page you see
                        exactly.
                    </Text>
                    <HeatmapSettings {...settings} />
                    <Button
                        variant="primary"
                        className="w-full"
                        data-attr={saveDataAttr}
                        loading={saving}
                        disabledReason={disabledReason}
                        onClick={onSave}
                    >
                        {saving && progress
                            ? `Capturing screen widths (${progress.done}/${progress.total})`
                            : 'Save to PostHog'}
                    </Button>
                    <Text size="xs" variant="muted">
                        Captures this page at several screen widths and saves them with the heatmap, so you can open it
                        in PostHog later. Works when the page is behind a login.
                    </Text>
                    {children}
                </>
            )}
        </div>
    )
}
