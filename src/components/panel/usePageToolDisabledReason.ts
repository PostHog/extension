import { useValues } from 'kea'

import { FEATURE_FLAGS } from '~/lib/constants'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { ToolbarFeatureGateStatus, toolbarFeatureGateStatus } from '~/shared/toolbarEntitlements'
import { useToolbarFeatureFlag } from '~/shared/toolbarPosthogJS'

import type { PageToolDefinition } from './extensionPageTools'

const GATE_DISABLED_REASONS: Record<ToolbarFeatureGateStatus, string | null> = {
    available: null,
    checking: 'Checking plan access…',
    unknown: "Couldn't check plan access. Close and open the panel to try again.",
    locked: 'Needs a pay-as-you-go subscription',
}

/** Disables the tools that the project's plan doesn't include. */
export function usePageToolDisabledReason(): (tool: PageToolDefinition) => string | null {
    const { entitlements } = useValues(extensionPanelLogic)
    const rolloutEnabled = useToolbarFeatureFlag(FEATURE_FLAGS.TOOLBAR_PAID_HEATMAPS)
    return (tool) =>
        tool.gate
            ? GATE_DISABLED_REASONS[toolbarFeatureGateStatus(tool.gate, rolloutEnabled, entitlements, false)]
            : null
}
