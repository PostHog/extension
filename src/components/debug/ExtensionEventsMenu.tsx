import { useActions, useValues } from 'kea'

import { Card } from '@posthog/quill'

import { ExtensionToolLoading } from '~/components/panel/ExtensionToolLoading'
import { NoPagePosthogBanner } from '~/components/panel/NoPagePosthogBanner'
import type { PageEventsCommand } from '~/logics/page/extensionPageEventsLogic'
import { extensionEventsLogic } from '~/logics/panel/extensionEventsLogic'
import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'
import { DebugEventRow, PageToolbarEventsState } from '~/messaging/pageToolbarBridge'
import { EventFilters, EventStreamControls } from '~/shared/debug/EventDebugControls'
import { EventRow } from '~/shared/debug/EventRow'
import { EventType } from '~/types'

function asEvent(row: DebugEventRow, eventsState: PageToolbarEventsState): EventType {
    const payload = row.uuid === eventsState.expandedEventId ? eventsState.expandedEventPayload : null
    return {
        uuid: row.uuid,
        event: row.event,
        timestamp: row.timestamp,
        properties: (payload?.properties as Record<string, any> | undefined) ?? {},
    } as EventType
}

export function ExtensionEventsMenu(): JSX.Element {
    const { eventsState, searchText } = useValues(extensionEventsLogic)
    const { setSearchText, exportEvents } = useActions(extensionEventsLogic)
    const { sendCommand } = useActions(extensionPageToolbarConnectionLogic)
    const send = (command: PageEventsCommand): void => sendCommand({ tool: 'events', command })

    if (!eventsState) {
        return <ExtensionToolLoading />
    }

    const { rows, totalCount, filteredCount, isPaused, bufferedCount } = eventsState
    const pinnedRows = rows.filter((row) => row.pinned)
    const unpinnedRows = rows.filter((row) => !row.pinned)
    const renderRow = (row: DebugEventRow): JSX.Element => (
        <EventRow
            key={row.uuid}
            e={asEvent(row, eventsState)}
            expanded={row.uuid === eventsState.expandedEventId}
            isPinned={row.pinned}
            expandedProperties={eventsState.expandedProperties}
            searchText={searchText}
            relativeTimestamps={eventsState.relativeTimestamps}
            onToggleExpand={() =>
                send({ type: 'expand-event', uuid: row.uuid === eventsState.expandedEventId ? null : row.uuid })
            }
            onTogglePin={(uuid) => send({ type: 'toggle-pinned-event', uuid })}
        />
    )

    return (
        <div className="flex flex-col gap-2">
            {!eventsState.available && <NoPagePosthogBanner consequence="the debugger can't see its events." />}
            <EventStreamControls
                extension
                searchText={searchText}
                isPaused={isPaused}
                bufferedCount={bufferedCount}
                totalCount={totalCount}
                onSearch={setSearchText}
                onTogglePaused={() => send({ type: 'toggle-events-paused' })}
                onClear={() => send({ type: 'clear-events' })}
            />
            {rows.length === 0 ? (
                <div className="p-2 text-xs text-muted-foreground">
                    {totalCount > 0 ? 'No events match your filters.' : 'Interact with your page to see events here.'}
                </div>
            ) : (
                <Card className="gap-0.5 p-1" translate="no">
                    {pinnedRows.length > 0 && (
                        <>
                            <div className="text-xs font-medium text-muted-foreground pl-1">Pinned</div>
                            {pinnedRows.map(renderRow)}
                            {unpinnedRows.length > 0 && (
                                <div className="text-xs font-medium text-muted-foreground pl-1 pt-1">Events</div>
                            )}
                        </>
                    )}
                    {unpinnedRows.map(renderRow)}
                </Card>
            )}
            {rows.length < filteredCount && (
                <div className="text-xs text-muted-foreground">
                    The panel shows the newest {rows.length} of {filteredCount} events. Export them to see all of them.
                </div>
            )}
            <div>
                <EventFilters
                    extension
                    totalCount={totalCount}
                    filteredCount={filteredCount}
                    countsByType={eventsState.countsByType}
                    selectedEventTypes={eventsState.selectedEventTypes}
                    hidePostHogProperties={eventsState.hidePostHogProperties}
                    hidePostHogFlags={eventsState.hidePostHogFlags}
                    relativeTimestamps={eventsState.relativeTimestamps}
                    onSelectType={(eventType, enabled) => send({ type: 'set-event-type-enabled', eventType, enabled })}
                    onHideProperties={(hide) => send({ type: 'set-hide-posthog-properties', hide })}
                    onHideFlags={(hide) => send({ type: 'set-hide-posthog-flags', hide })}
                    onToggleTimestamps={() => send({ type: 'toggle-relative-timestamps' })}
                    onExport={exportEvents}
                />
            </div>
        </div>
    )
}
