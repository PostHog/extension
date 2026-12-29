import type { AvailableFeature, ToolbarEntitlements } from '~/types'

/** `checking` and `unknown` block the feature like `locked` does, but the plan is not the reason. */
export type ToolbarFeatureGateStatus = 'available' | 'checking' | 'unknown' | 'locked'

export function toolbarFeatureGateStatus(
    feature: AvailableFeature,
    rolloutEnabled: boolean,
    entitlements: ToolbarEntitlements | null,
    entitlementsLoading: boolean
): ToolbarFeatureGateStatus {
    if (!rolloutEnabled) {
        return 'available'
    }

    if (entitlementsLoading) {
        return 'checking'
    }

    const entitled = entitlements?.[feature]
    if (entitled === true) {
        return 'available'
    }

    return entitled === false ? 'locked' : 'unknown'
}
