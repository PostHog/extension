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

import { ActionEditor } from '~/tools/actions/panel/ActionEditor'
import { ActionsList } from '~/tools/actions/panel/ActionsList'
import { InspectedElement } from '~/tools/elements/panel/InspectedElement'
import { SelectorCountContext, SelectorMatchCounter } from '~/tools/elements/SelectorCountContext'
import { EventsMenu } from '~/tools/events/panel/EventsMenu'
import { ExperimentEditor } from '~/tools/experiments/panel/ExperimentEditor'
import { ExperimentsList } from '~/tools/experiments/panel/ExperimentsList'
import { FlagsMenu } from '~/tools/flags/panel/FlagsMenu'
import { HeatmapMenu } from '~/tools/heatmaps/panel/HeatmapMenu'
import { MoreMenu } from '~/tools/more/panel/MoreMenu'
import { WebVitalsMenu } from '~/tools/web-vitals/panel/WebVitalsMenu'

import { pageConnectionLogic } from './pageConnectionLogic'
import { PAGE_TOOLS, PageToolDefinition, PageToolMode } from './pageToolDefinitions'
import { panelLogic } from './panelLogic'
import { ToolList } from './ToolList'
import { usePageToolDisabledReason } from './usePageToolDisabledReason'

function ToolBody({ mode }: { mode: PageToolMode }): JSX.Element {
    const { selectedActionId, selectedExperimentId } = useValues(pageConnectionLogic)

    switch (mode) {
        case 'inspect':
            return (
                <>
                    <Text size="xs" variant="muted" className="m-0">
                        Click an element to keep it selected. Press Esc to stop.
                    </Text>
                    <InspectedElement />
                </>
            )
        case 'heatmap':
            return <HeatmapMenu />
        case 'actions':
            return selectedActionId !== null ? <ActionEditor /> : <ActionsList />
        case 'flags':
            return <FlagsMenu />
        case 'events':
            return <EventsMenu />
        case 'web-vitals':
            return <WebVitalsMenu />
        case 'experiments':
            return selectedExperimentId !== null ? <ExperimentEditor /> : <ExperimentsList />
        case 'more':
            return <MoreMenu />
    }
}

function ToolHeader({ tool }: { tool: PageToolDefinition }): JSX.Element {
    const { openFeature } = useActions(panelLogic)
    const { setMode } = useActions(pageConnectionLogic)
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
                    data-attr={`feature-${feature.key}`}
                >
                    <IconExternal />
                </Button>
            )}
            <Button
                size="icon"
                aria-label={`Close ${tool.label.toLowerCase()}`}
                tooltip={`Close ${tool.label.toLowerCase()}`}
                onClick={() => setMode('none')}
                data-attr="close-tool"
            >
                <IconX />
            </Button>
        </div>
    )
}

export function PageTools(): JSX.Element {
    useMountedLogic(pageConnectionLogic)
    const { mode, connectionStatus, pageState, selectorCounter } = useValues(pageConnectionLogic)
    const { setMode, connectPage, requestSelectorCount } = useActions(pageConnectionLogic)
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
                                data-attr={`mode-${tool.mode}`}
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
                            <Button variant="outline" onClick={connectPage} data-attr="reconnect">
                                Try again
                            </Button>
                        </CalloutActions>
                    </Callout>
                ) : activeTool ? (
                    <>
                        <ToolHeader tool={activeTool} />
                        {pageState?.wasRequestDenied ? (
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
                    <ToolList />
                )}
            </div>
        </SelectorCountContext.Provider>
    )
}
