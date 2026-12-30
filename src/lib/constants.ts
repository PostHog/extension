// The rollout flags the extension reads.
export const FEATURE_FLAGS = {
    HEATMAPS_CLICKMAP_DISCRIMINATORS: 'heatmaps-clickmap-discriminators',
    // pinned: the flag's key in PostHog
    PAID_HEATMAPS: 'toolbar-paid-heatmaps',
} as const

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS]
