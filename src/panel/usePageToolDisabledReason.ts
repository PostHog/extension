import { useValues } from 'kea'

import { FEATURE_FLAGS } from '~/lib/constants'
import { useToolbarFeatureFlag } from '~/lib/toolbarPosthogJS'

import type { PageToolDefinition } from './extensionPageTools'
import { extensionPanelLogic } from './extensionPanelLogic'
import { ToolbarFeatureGateStatus, toolbarFeatureGateStatus } from './toolbarEntitlements'

const GATE_DISABLED_REASONS: Record<ToolbarFeatureGateStatus, string | null> = {
    available: null,
    unknown: "Couldn't check plan access. Close and open the panel to try again.",
    locked: 'Needs a pay-as-you-go subscription',
}

/** Disables the tools that the project's plan doesn't include. */
export function usePageToolDisabledReason(): (tool: PageToolDefinition) => string | null {
    const { entitlements } = useValues(extensionPanelLogic)
    const rolloutEnabled = useToolbarFeatureFlag(FEATURE_FLAGS.TOOLBAR_PAID_HEATMAPS)
    return (tool) =>
        tool.gate ? GATE_DISABLED_REASONS[toolbarFeatureGateStatus(tool.gate, rolloutEnabled, entitlements)] : null
}
