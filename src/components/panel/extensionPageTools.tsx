import {
    IconBolt,
    IconCursorClick,
    IconEllipsis,
    IconFlask,
    IconLive,
    IconPieChart,
    IconSearch,
    IconToggle,
} from '@posthog/icons'

import type { PageToolbarMode } from '~/messaging/pageToolbarBridge'
import { urls } from '~/shared/urls'
import { AvailableFeature } from '~/types'

export type PageToolMode = Exclude<PageToolbarMode, 'none'>

// pinned: sent as the `feature` property of `toolbar extension feature opened`
export type ExtensionFeatureKey = 'heatmaps' | 'actions' | 'feature-flags' | 'experiments' | 'web-vitals'

export interface PageToolDefinition {
    mode: PageToolMode
    label: string
    description: string
    icon: JSX.Element
    /** The tool's page in PostHog. */
    feature?: { key: ExtensionFeatureKey; path: string }
    /** The paid feature that gates this tool. */
    gate?: AvailableFeature
}

/** The page tools, in the order the panel shows them. */
export const PAGE_TOOLS: PageToolDefinition[] = [
    {
        mode: 'inspect',
        label: 'Inspect',
        description: "Hover the page to see each element's selector, clicks and actions",
        icon: <IconSearch />,
    },
    {
        mode: 'heatmap',
        label: 'Heatmap',
        description: 'Show where people click and how far they scroll',
        icon: <IconCursorClick />,
        feature: { key: 'heatmaps', path: urls.heatmaps() },
        gate: AvailableFeature.TOOLBAR_HEATMAPS,
    },
    {
        mode: 'actions',
        label: 'Actions',
        description: 'Create and edit actions from elements on the page',
        icon: <IconBolt />,
        feature: { key: 'actions', path: urls.actions() },
    },
    {
        mode: 'flags',
        label: 'Feature flags',
        description: 'Override feature flags on this page',
        icon: <IconToggle />,
        feature: { key: 'feature-flags', path: urls.featureFlags() },
    },
    {
        mode: 'events',
        label: 'Events',
        description: 'Watch the events this page sends, as it sends them',
        icon: <IconLive />,
    },
    {
        mode: 'web-vitals',
        label: 'Web vitals',
        description: 'Check how fast this page loads',
        icon: <IconPieChart />,
        feature: { key: 'web-vitals', path: urls.webAnalyticsWebVitals() },
    },
    {
        mode: 'experiments',
        label: 'Experiments',
        description: 'Build no-code web experiments and preview their variants on the page',
        icon: <IconFlask />,
        feature: { key: 'experiments', path: urls.experiments() },
    },
    {
        mode: 'more',
        label: 'More',
        description: 'Debug info, PII masking and screenshots for events',
        icon: <IconEllipsis />,
    },
]
