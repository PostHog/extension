import type { AvailableFeature, Entitlements } from '~/types'

/** `unknown` blocks the feature like `locked` does, but the plan is not the reason. */
export type FeatureGateStatus = 'available' | 'unknown' | 'locked'

export function featureGateStatus(
    feature: AvailableFeature,
    rolloutEnabled: boolean,
    entitlements: Entitlements | null
): FeatureGateStatus {
    if (!rolloutEnabled) {
        return 'available'
    }

    const entitled = entitlements?.[feature]
    if (entitled === true) {
        return 'available'
    }

    return entitled === false ? 'locked' : 'unknown'
}
