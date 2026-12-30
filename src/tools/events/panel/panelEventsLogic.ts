import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'

import type { PageEventsState, PageState } from '~/messaging/pageProtocol'
import type { PageCommand } from '~/messaging/pageProtocol'
import { pageConnectionLogic } from '~/panel/pageConnectionLogic'
import { capturePageToolUsed } from '~/panel/usageEvents'

export interface panelEventsLogicValues {
    pageState: PageState | null // pageConnectionLogic
    eventsState: PageEventsState | null
    searchText: string
}

export interface panelEventsLogicActions {
    sendCommand: (message: PageCommand) => {
        message: PageCommand
    } // pageConnectionLogic
    exportEvents: () => {
        value: true
    }
    setSearchText: (searchText: string) => {
        searchText: string
    }
}

export interface panelEventsLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        eventsState: (pageState: PageState | null) => PageEventsState | null
    }
}

export type panelEventsLogicType = MakeLogicType<
    panelEventsLogicValues,
    panelEventsLogicActions,
    Record<string, any>,
    panelEventsLogicMeta
>

/** The panel side of the event debugger. The page runs the debugger logic, which keeps the events. */
export const panelEventsLogic = kea<panelEventsLogicType>([
    path(['toolbar', 'extension', 'extensionEventsLogic']),
    connect(() => ({
        values: [pageConnectionLogic, ['pageState']],
        actions: [pageConnectionLogic, ['sendCommand']],
    })),
    actions({
        setSearchText: (searchText: string) => ({ searchText }),
        exportEvents: true,
    }),
    reducers({
        // The page filters with the search a moment later, so the input keeps what the user typed meanwhile.
        searchText: ['', { setSearchText: (_, { searchText }) => searchText }],
    }),
    selectors({
        eventsState: [
            (s) => [s.pageState],
            (pageState: PageState | null): PageEventsState | null => pageState?.events ?? null,
        ],
    }),
    listeners(({ actions }) => ({
        setSearchText: ({ searchText }) =>
            actions.sendCommand({ tool: 'events', command: { type: 'set-events-search', searchText } }),
        exportEvents: () => {
            actions.sendCommand({ tool: 'events', command: { type: 'export-events' } })
            capturePageToolUsed('export-events')
        },
    })),
])
