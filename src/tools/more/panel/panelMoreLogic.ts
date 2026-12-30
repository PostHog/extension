import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'

import { openTab } from '~/browser/extensionBrowser'
import { PageMoreState, PageState } from '~/messaging/pageProtocol'
import type { PageCommand } from '~/messaging/pageProtocol'
import { pageConnectionLogic } from '~/panel/pageConnectionLogic'
import { capturePageToolUsed } from '~/panel/usageEvents'
import type { PageMoreCommand } from '~/tools/more/page/pageMoreLogic'

export interface panelMoreLogicValues {
    pageState: PageState | null // pageConnectionLogic
    screenshotPreview: string | null // pageConnectionLogic
    moreState: PageMoreState | null
    screenshotEventName: string
}

export interface panelMoreLogicActions {
    sendCommand: (message: PageCommand) => {
        message: PageCommand
    } // pageConnectionLogic
    closeScreenshot: () => {
        value: true
    }
    openSessionRecording: (url: string) => {
        url: string
    }
    selectScreenshotEvent: (
        id: string,
        name: string
    ) => {
        id: string
        name: string
    }
    sendMoreCommand: (command: PageMoreCommand) => {
        command: PageMoreCommand
    }
    setPiiMasking: (enabled: boolean) => {
        enabled: boolean
    }
    setScreenshotEventName: (name: string) => {
        name: string
    }
    takeScreenshot: () => {
        value: true
    }
    uploadScreenshot: () => {
        value: true
    }
}

export interface panelMoreLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        moreState: (pageState: PageState | null) => PageMoreState | null
    }
}

export type panelMoreLogicType = MakeLogicType<
    panelMoreLogicValues,
    panelMoreLogicActions,
    Record<string, any>,
    panelMoreLogicMeta
>

/** The panel side of the "More" menu tools. */
export const panelMoreLogic = kea<panelMoreLogicType>([
    path(['toolbar', 'extension', 'extensionMoreLogic']),
    connect(() => ({
        values: [pageConnectionLogic, ['pageState', 'screenshotPreview']],
        actions: [pageConnectionLogic, ['sendCommand']],
    })),
    actions({
        sendMoreCommand: (command: PageMoreCommand) => ({ command }),
        openSessionRecording: (url: string) => ({ url }),
        setPiiMasking: (enabled: boolean) => ({ enabled }),
        takeScreenshot: true,
        setScreenshotEventName: (name: string) => ({ name }),
        selectScreenshotEvent: (id: string, name: string) => ({ id, name }),
        uploadScreenshot: true,
        closeScreenshot: true,
    }),
    reducers({
        // The page searches event names a moment later, so the input keeps what the user typed meanwhile.
        screenshotEventName: [
            '',
            {
                setScreenshotEventName: (_, { name }) => name,
                selectScreenshotEvent: (_, { name }) => name,
                closeScreenshot: () => '',
                takeScreenshot: () => '',
            },
        ],
    }),
    selectors({
        moreState: [
            (s) => [s.pageState],
            (pageState: PageState | null): PageMoreState | null => pageState?.more ?? null,
        ],
    }),
    listeners(({ actions }) => ({
        sendMoreCommand: ({ command }) => actions.sendCommand({ tool: 'more', command }),
        openSessionRecording: ({ url }) => {
            void openTab(url)
            capturePageToolUsed('view-session-recording')
        },
        setPiiMasking: ({ enabled }) => {
            actions.sendMoreCommand({ type: 'set-pii-masking', enabled })
            if (enabled) {
                capturePageToolUsed('pii-masking')
            }
        },
        takeScreenshot: () => actions.sendMoreCommand({ type: 'take-screenshot' }),
        setScreenshotEventName: ({ name }) => actions.sendMoreCommand({ type: 'set-screenshot-event-name', name }),
        selectScreenshotEvent: ({ id }) => actions.sendMoreCommand({ type: 'select-screenshot-event', id }),
        uploadScreenshot: () => {
            actions.sendMoreCommand({ type: 'upload-screenshot' })
            capturePageToolUsed('screenshot-for-event')
        },
        closeScreenshot: () => actions.sendMoreCommand({ type: 'close-screenshot' }),
    })),
])
