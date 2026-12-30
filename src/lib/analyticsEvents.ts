/**
 * Every event the extension sends to PostHog's usage analytics. A new event goes here too.
 *
 * Toolbar naming exception: the names start with "toolbar" because the extension grew out of PostHog's toolbar. Existing charts and dashboards
 * use them, and renaming one would split its history. The same goes for the values of their properties.
 */
export const ANALYTICS_EVENTS = {
    AUTHENTICATED: 'toolbar extension authenticated',
    AUTHORIZED_URL_OPENED: 'toolbar extension authorized url opened',
    FEATURE_OPENED: 'toolbar extension feature opened',
    PAGE_TOOL_USED: 'toolbar extension page tool used',
    PANEL_STATE: 'toolbar extension panel state',
    PROJECT_DISCONNECTED: 'toolbar extension project disconnected',
    PROJECT_SWITCHED: 'toolbar extension project switched',

    CLICKMAP_PROCESSED: 'toolbar clickmap processed',
    ELEMENT_SELECTED: 'toolbar selected HTML element',
    FLAG_COMPARISON_COMPLETED: 'toolbar feature flag comparison completed',
    FLAG_COMPARISON_FAILED: 'toolbar feature flag comparison failed',
    FLAG_COMPARISON_STARTED: 'toolbar feature flag comparison started',
    FLAG_OVERRIDDEN: 'toolbar feature flag overridden',
    FLAG_OVERRIDE_REMOVED: 'toolbar feature flag override removed',
    FLAGS_IMPERSONATED: 'toolbar flags impersonated',
    HEATMAP_AREA_FILTER_CHANGED: 'toolbar heatmap area filter changed',
    HEATMAP_AREA_SELECTION_STARTED: 'toolbar heatmap area selection started',
    HEATMAP_VARIANT_FILTER_CHANGED: 'toolbar heatmap variant filter changed',
    MEDIA_PREVIEW_UPLOADED: 'media preview uploaded',
    MODE_TRIGGERED: 'toolbar mode triggered',
} as const
