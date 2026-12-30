import { useValues } from 'kea'

import { FEATURE_FLAGS } from '~/lib/constants'
import { useFeatureFlag } from '~/lib/internalPosthog'

import { FeatureGateStatus, featureGateStatus } from './featureGate'
import type { PageToolDefinition } from './pageToolDefinitions'
import { panelLogic } from './panelLogic'

const GATE_DISABLED_REASONS: Record<FeatureGateStatus, string | null> = {
    available: null,
    unknown: "Couldn't check plan access. Close and open the panel to try again.",
    locked: 'Needs a pay-as-you-go subscription',
}

/** Disables the tools that the project's plan doesn't include. */
export function usePageToolDisabledReason(): (tool: PageToolDefinition) => string | null {
    const { entitlements } = useValues(panelLogic)
    const rolloutEnabled = useFeatureFlag(FEATURE_FLAGS.PAID_HEATMAPS)
    return (tool) =>
        tool.gate ? GATE_DISABLED_REASONS[featureGateStatus(tool.gate, rolloutEnabled, entitlements)] : null
}
