import type { AvailableFeature, ToolbarEntitlements } from '~/types'

/** `unknown` blocks the feature like `locked` does, but the plan is not the reason. */
export type ToolbarFeatureGateStatus = 'available' | 'unknown' | 'locked'

export function toolbarFeatureGateStatus(
    feature: AvailableFeature,
    rolloutEnabled: boolean,
    entitlements: ToolbarEntitlements | null
): ToolbarFeatureGateStatus {
    if (!rolloutEnabled) {
        return 'available'
    }

    const entitled = entitlements?.[feature]
    if (entitled === true) {
        return 'available'
    }

    return entitled === false ? 'locked' : 'unknown'
}
