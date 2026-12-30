import type { AvailableFeature, ToolbarEntitlements } from '~/types'

const ENTITLEMENTS_PATH = '/api/user/toolbar_entitlements'
const ENTITLEMENTS_TIMEOUT_MS = 5000

/** Sends the PostHog session cookie, because the endpoint takes no token. It answers for the user's current project. */
export function fetchToolbarEntitlements(uiHost: string): Promise<Response> {
    return fetch(`${uiHost}${ENTITLEMENTS_PATH}`, {
        credentials: 'include',
        signal: AbortSignal.timeout(ENTITLEMENTS_TIMEOUT_MS),
    })
}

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
