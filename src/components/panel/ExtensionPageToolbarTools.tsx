import { useActions, useMountedLogic, useValues } from 'kea'
import { useMemo } from 'react'

import { IconExternal, IconX } from '@posthog/icons'
import {
    Button,
    Callout,
    CalloutActions,
    CalloutContent,
    CalloutDescription,
    Heading,
    Text,
    Toolbar,
    ToolbarButton,
} from '@posthog/quill'

import { ExtensionActionEditor } from '~/components/actions/ExtensionActionEditor'
import { ExtensionActionsList } from '~/components/actions/ExtensionActionsList'
import { ExtensionEventsMenu } from '~/components/debug/ExtensionEventsMenu'
import { ExtensionInspectedElement } from '~/components/elements/ExtensionInspectedElement'
import { ExtensionExperimentEditor } from '~/components/experiments/ExtensionExperimentEditor'
import { ExtensionExperimentsList } from '~/components/experiments/ExtensionExperimentsList'
import { ExtensionFlagsMenu } from '~/components/flags/ExtensionFlagsMenu'
import { ExtensionMoreMenu } from '~/components/more/ExtensionMoreMenu'
import { ExtensionHeatmapMenu } from '~/components/stats/ExtensionHeatmapMenu'
import { ExtensionWebVitalsMenu } from '~/components/web-vitals/ExtensionWebVitalsMenu'
import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { SelectorCountContext, SelectorMatchCounter } from '~/shared/actions/SelectorCountContext'

import { PAGE_TOOLS, PageToolDefinition, PageToolMode } from './extensionPageTools'
import { ExtensionToolList } from './ExtensionToolList'
import { usePageToolDisabledReason } from './usePageToolDisabledReason'

function ToolBody({ mode }: { mode: PageToolMode }): JSX.Element {
    const { selectedActionId, selectedExperimentId } = useValues(extensionPageToolbarConnectionLogic)

    switch (mode) {
        case 'inspect':
            return (
                <>
                    <Text size="xs" variant="muted" className="m-0">
                        Click an element to keep it selected. Press Esc to stop.
                    </Text>
                    <ExtensionInspectedElement />
                </>
            )
        case 'heatmap':
            return <ExtensionHeatmapMenu />
        case 'actions':
            return selectedActionId !== null ? <ExtensionActionEditor /> : <ExtensionActionsList />
        case 'flags':
            return <ExtensionFlagsMenu />
        case 'events':
            return <ExtensionEventsMenu />
        case 'web-vitals':
            return <ExtensionWebVitalsMenu />
        case 'experiments':
            return selectedExperimentId !== null ? <ExtensionExperimentEditor /> : <ExtensionExperimentsList />
        case 'more':
            return <ExtensionMoreMenu />
    }
}

function ToolHeader({ tool }: { tool: PageToolDefinition }): JSX.Element {
    const { openFeature } = useActions(extensionPanelLogic)
    const { setMode } = useActions(extensionPageToolbarConnectionLogic)
    const { feature } = tool

    return (
        <div className="flex items-start gap-1">
            <div className="flex min-w-0 flex-1 flex-col">
                <Heading size="sm" className="m-0 truncate">
                    {tool.label}
                </Heading>
                <Text size="xs" variant="muted" className="m-0">
                    {tool.description}
                </Text>
            </div>
            {feature && (
                <Button
                    size="icon"
                    aria-label={`Open ${tool.label.toLowerCase()} in PostHog`}
                    tooltip={`Open ${tool.label.toLowerCase()} in PostHog`}
                    onClick={() => openFeature(feature.key, feature.path)}
                    data-attr={`toolbar-extension-feature-${feature.key}`}
                >
                    <IconExternal />
                </Button>
            )}
            <Button
                size="icon"
                aria-label={`Close ${tool.label.toLowerCase()}`}
                tooltip={`Close ${tool.label.toLowerCase()}`}
                onClick={() => setMode('none')}
                data-attr="toolbar-extension-close-tool"
            >
                <IconX />
            </Button>
        </div>
    )
}

export function ExtensionPageToolbarTools(): JSX.Element {
    useMountedLogic(extensionPageToolbarConnectionLogic)
    const { mode, connectionStatus, pageToolbarState, selectorCounter } = useValues(extensionPageToolbarConnectionLogic)
    const { setMode, connectPage, requestSelectorCount } = useActions(extensionPageToolbarConnectionLogic)
    const disabledReason = usePageToolDisabledReason()
    const activeTool = PAGE_TOOLS.find((tool) => tool.mode === mode)
    // The page counts selector matches for every editor in the panel.
    const counter = useMemo<SelectorMatchCounter>(
        () => ({ count: selectorCounter.count, request: requestSelectorCount }),
        [selectorCounter, requestSelectorCount]
    )

    return (
        <SelectorCountContext.Provider value={counter}>
            <div className="flex flex-1 flex-col gap-3">
                {activeTool && (
                    <Toolbar aria-label="Page tools" className="justify-between">
                        {PAGE_TOOLS.map((tool) => (
                            <ToolbarButton
                                key={tool.mode}
                                size="icon"
                                className="flex-1 [&>svg]:size-4.5"
                                aria-label={tool.label}
                                tooltip={tool.label}
                                pressed={mode === tool.mode}
                                disabledReason={disabledReason(tool)}
                                onClick={() => setMode(mode === tool.mode ? 'none' : tool.mode)}
                                data-attr={`toolbar-extension-mode-${tool.mode}`}
                            >
                                {tool.icon}
                            </ToolbarButton>
                        ))}
                    </Toolbar>
                )}
                {connectionStatus === 'failed' ? (
                    <Callout tone="warning" role="alert">
                        <CalloutContent>
                            <CalloutDescription>
                                The extension couldn't reach this page. Reload the page and try again.
                            </CalloutDescription>
                        </CalloutContent>
                        <CalloutActions>
                            <Button variant="outline" onClick={connectPage} data-attr="toolbar-extension-reconnect">
                                Try again
                            </Button>
                        </CalloutActions>
                    </Callout>
                ) : activeTool ? (
                    <>
                        <ToolHeader tool={activeTool} />
                        {pageToolbarState?.wasRequestDenied ? (
                            <Callout tone="warning" role="alert">
                                <CalloutContent>
                                    <CalloutDescription>
                                        You don't have access to everything the tools use in this project. Ask a project
                                        admin for access.
                                    </CalloutDescription>
                                </CalloutContent>
                            </Callout>
                        ) : null}
                        <ToolBody mode={activeTool.mode} />
                    </>
                ) : (
                    <ExtensionToolList />
                )}
            </div>
        </SelectorCountContext.Provider>
    )
}
