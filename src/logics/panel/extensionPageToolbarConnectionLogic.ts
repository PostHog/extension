import {
    MakeLogicType,
    actions,
    afterMount,
    beforeUnmount,
    connect,
    kea,
    listeners,
    path,
    reducers,
    selectors,
} from 'kea'
import { subscriptions } from 'kea-subscriptions'

import { bindTab } from '~/browser/backgroundClient'
import type { ExtensionPort } from '~/browser/extensionApi'
import {
    connectToPageToolbar,
    ensureContentScript,
    injectPageAgent,
    openTab,
    readDocumentId,
} from '~/browser/extensionBrowser'
import { capturePageToolUsed } from '~/browser/extensionTelemetry'
import type { ToolbarProject } from '~/lib/toolbar/toolbarProject'
import {
    PageToolbarCommand,
    PageToolbarMode,
    PageToolbarRequest,
    PageToolbarState,
    isPageToolbarMessage,
} from '~/messaging/pageToolbarBridge'
import type {
    PageToolbarHeatmapState,
    PageToolbarInspectState,
    PageToolbarWebVitalsState,
} from '~/messaging/pageToolbarBridge'
import type { SelectorMatchCounter } from '~/shared/actions/SelectorCountContext'
import type { FlagComparison } from '~/shared/flags/flagComparisonLogic'
import { urls } from '~/shared/urls'

import { extensionPanelLogic } from './extensionPanelLogic'

export type PageToolbarConnectionStatus = 'idle' | 'connecting' | 'connected' | 'failed'

// The panel asks about the selectors its open form shows, so a short list covers it.
const MAX_REQUESTED_SELECTORS = 20

export interface extensionPageToolbarConnectionLogicValues {
    dataAttributes: string[] // extensionPanelLogic
    project: ToolbarProject | null // extensionPanelLogic
    projectUrl: (path: string) => string // extensionPanelLogic
    tabId: number | null // extensionPanelLogic
    tabUrl: string | null | undefined // extensionPanelLogic
    uiHost: string // extensionPanelLogic
    connectionStatus: PageToolbarConnectionStatus
    flagComparison: FlagComparison | null
    heatmap: PageToolbarHeatmapState | null
    inspect: PageToolbarInspectState | null
    mode: PageToolbarMode
    pageToolbarState: PageToolbarState | null
    requestedSelectors: string[]
    screenshotPreview: string | null
    selectedActionId: number | 'new' | null
    selectedExperimentId: number | 'new' | null
    selectorCounter: Pick<SelectorMatchCounter, 'count'>
    wantedMode: PageToolbarMode
    projectKey: string | null
    webVitals: PageToolbarWebVitalsState | null
    wildcardHrefDraft: string | null
}

export interface extensionPageToolbarConnectionLogicActions {
    retry: () => {
        value: true
    } // extensionPanelLogic
    setTab: (
        tabId: number | null,
        tabUrl: string | null
    ) => {
        tabId: number | null
        tabUrl: string | null
    } // extensionPanelLogic
    connectPage: () => {
        value: true
    }
    openHeatmapInPostHog: (shortId: string) => {
        shortId: string
    }
    receiveFlagComparison: (comparison: FlagComparison | null) => {
        comparison: FlagComparison | null
    }
    receivePatch: (patch: Partial<PageToolbarState>) => {
        patch: Partial<PageToolbarState>
    }
    receiveScreenshotPreview: (dataUrl: string) => {
        dataUrl: string
    }
    receiveState: (state: PageToolbarState | null) => {
        state: PageToolbarState | null
    }
    requestSelectorCount: (selector: string) => {
        selector: string
    }
    sendCommand: (message: PageToolbarCommand) => {
        message: PageToolbarCommand
    }
    setConnectionStatus: (status: PageToolbarConnectionStatus) => {
        status: PageToolbarConnectionStatus
    }
    setMode: (mode: PageToolbarMode) => {
        mode: PageToolbarMode
    }
    setWildcardHref: (href: string) => {
        href: string
    }
}

export interface extensionPageToolbarConnectionLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        projectKey: (uiHost: string, project: ToolbarProject | null) => string | null
        mode: (pageToolbarState: PageToolbarState | null, wantedMode: PageToolbarMode) => PageToolbarMode
        inspect: (pageToolbarState: PageToolbarState | null) => PageToolbarInspectState | null
        heatmap: (pageToolbarState: PageToolbarState | null) => PageToolbarHeatmapState | null
        webVitals: (pageToolbarState: PageToolbarState | null) => PageToolbarWebVitalsState | null
        selectedActionId: (pageToolbarState: PageToolbarState | null) => number | 'new' | null
        selectedExperimentId: (pageToolbarState: PageToolbarState | null) => number | 'new' | null
        selectorCounter: (pageToolbarState: PageToolbarState | null) => Pick<SelectorMatchCounter, 'count'>
    }
}

export type extensionPageToolbarConnectionLogicType = MakeLogicType<
    extensionPageToolbarConnectionLogicValues,
    extensionPageToolbarConnectionLogicActions,
    Record<string, any>,
    extensionPageToolbarConnectionLogicMeta
>

export const extensionPageToolbarConnectionLogic = kea<extensionPageToolbarConnectionLogicType>([
    path(['toolbar', 'extension', 'extensionPageToolbarConnectionLogic']),
    connect(() => ({
        values: [extensionPanelLogic, ['tabId', 'tabUrl', 'uiHost', 'dataAttributes', 'project', 'projectUrl']],
        actions: [extensionPanelLogic, ['setTab', 'retry']],
    })),
    actions({
        connectPage: true,
        setConnectionStatus: (status: PageToolbarConnectionStatus) => ({ status }),
        receiveState: (state: PageToolbarState | null) => ({ state }),
        receivePatch: (patch: Partial<PageToolbarState>) => ({ patch }),
        receiveScreenshotPreview: (dataUrl: string) => ({ dataUrl }),
        receiveFlagComparison: (comparison: FlagComparison | null) => ({ comparison }),
        sendCommand: (message: PageToolbarCommand) => ({ message }),
        setMode: (mode: PageToolbarMode) => ({ mode }),
        setWildcardHref: (href: string) => ({ href }),
        openHeatmapInPostHog: (shortId: string) => ({ shortId }),
        requestSelectorCount: (selector: string) => ({ selector }),
    }),
    reducers({
        connectionStatus: [
            'idle' as PageToolbarConnectionStatus,
            { setConnectionStatus: (_, { status }) => status, connectPage: () => 'connecting' },
        ],
        // A patch keeps every slice it doesn't carry, so a component that reads one slice skips unrelated messages.
        pageToolbarState: [
            null as PageToolbarState | null,
            {
                receiveState: (_, { state }) => state,
                receivePatch: (state, { patch }) => (state ? { ...state, ...patch } : state),
                // Not on `setTab`: the page sends its whole state only to a new connection.
                connectPage: () => null,
            },
        ],
        screenshotPreview: [
            null as string | null,
            {
                receiveScreenshotPreview: (_, { dataUrl }) => dataUrl,
                receiveState: () => null,
                connectPage: () => null,
            },
        ],
        flagComparison: [
            null as FlagComparison | null,
            {
                receiveFlagComparison: (_, { comparison }) => comparison,
                receiveState: () => null,
                connectPage: () => null,
            },
        ],
        // The page echoes the URL back a moment later. Until then the input shows what the user typed, so a fast typist
        // doesn't lose characters to an older echo.
        wildcardHrefDraft: [
            null as string | null,
            {
                setWildcardHref: (_, { href }) => href,
                receivePatch: (draft, { patch }) => (patch.heatmap?.wildcardHref === draft ? null : draft),
                setTab: () => null,
            },
        ],
        // The page loses its tools when it reloads, so the panel turns the mode the user picked back on.
        wantedMode: [
            'none' as PageToolbarMode,
            {
                setMode: (_, { mode }) => mode,
                // A new page starts without a mode, and a second reload can come before it gets this one.
                receiveState: (mode, { state }) => (mode === 'none' ? (state?.mode ?? mode) : mode),
                receivePatch: (mode, { patch }) => patch.mode ?? mode,
            },
        ],
        requestedSelectors: [
            [] as string[],
            {
                requestSelectorCount: (selectors, { selector }) =>
                    selectors.includes(selector) ? selectors : [...selectors, selector].slice(-MAX_REQUESTED_SELECTORS),
            },
        ],
    }),
    selectors({
        // Every answer from PostHog makes a new project object, so this tells the projects apart.
        projectKey: [
            (s) => [s.uiHost, s.project],
            (uiHost: string, project: ToolbarProject | null): string | null => project && `${uiHost}|${project.teamId}`,
        ],
        mode: [
            (s) => [s.pageToolbarState, s.wantedMode],
            (pageToolbarState: PageToolbarState | null, wantedMode: PageToolbarMode): PageToolbarMode =>
                pageToolbarState?.mode ?? wantedMode,
        ],
        inspect: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null) => pageToolbarState?.inspect ?? null,
        ],
        heatmap: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null) => pageToolbarState?.heatmap ?? null,
        ],
        webVitals: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null) => pageToolbarState?.webVitals ?? null,
        ],
        selectedActionId: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null) => pageToolbarState?.actions.selectedActionId ?? null,
        ],
        selectedExperimentId: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null) => pageToolbarState?.experiments.selectedExperimentId ?? null,
        ],
        selectorCounter: [
            (s) => [s.pageToolbarState],
            (pageToolbarState: PageToolbarState | null): Pick<SelectorMatchCounter, 'count'> => ({
                count: (selector, scope = 'deep') => {
                    const counts = pageToolbarState?.selectorCounts[selector]
                    return counts ? counts[scope] : counts
                },
            }),
        ],
    }),
    listeners(({ actions, values, cache }) => {
        const post = (message: PageToolbarRequest): void => {
            cache.port?.postMessage(message)
        }

        const sendSelectors = (): void => {
            if (values.requestedSelectors.length > 0) {
                actions.sendCommand({
                    tool: 'selectors',
                    command: { type: 'count-selectors', selectors: values.requestedSelectors },
                })
            }
        }

        return {
            connectPage: async (_, breakpoint) => {
                cache.port?.disconnect()
                cache.port = null
                const { tabId, tabUrl, uiHost, dataAttributes, project } = values
                if (tabId === null || !tabUrl || !project) {
                    actions.setConnectionStatus('idle')
                    return
                }

                try {
                    // The page tools make requests as soon as they start, so the worker must know the tab first.
                    await bindTab({ tabId, origin: new URL(tabUrl).origin, uiHost, project })
                    await Promise.all([ensureContentScript(tabId), injectPageAgent(tabId)])
                } catch {
                    actions.setConnectionStatus('failed')
                    return
                }

                breakpoint()
                cache.documentId = await readDocumentId(tabId)
                breakpoint()
                if (cache.documentId === null) {
                    // The tab left the page in the meantime, and the next one gets its own `setTab`.
                    actions.setConnectionStatus('idle')
                    return
                }

                const port: ExtensionPort = connectToPageToolbar(tabId)
                cache.port = port
                cache.portTabId = tabId
                port.onMessage.addListener((message) => {
                    if (!isPageToolbarMessage(message) || cache.port !== port) {
                        return
                    }

                    if (message.type === 'state') {
                        actions.receiveState(message.state)
                    } else if (message.type === 'patch') {
                        actions.receivePatch(message.patch)
                    } else if (message.type === 'screenshot-preview') {
                        actions.receiveScreenshotPreview(message.dataUrl)
                    } else if (message.type === 'flag-comparison') {
                        actions.receiveFlagComparison(message.comparison)
                    } else if (message.type === 'token-expired') {
                        // The background worker already ended the session, so this asks the person to connect.
                        actions.retry()
                    }
                })
                // The port closes when the tab loads another page, unless the browser keeps the old one to go back to.
                port.onDisconnect.addListener(() => {
                    if (cache.port === port) {
                        cache.port = null
                        actions.setConnectionStatus('idle')
                        actions.receiveState(null)
                    }
                })
                post({
                    type: 'start',
                    session: { uiHost, project, dataAttributes },
                    href: tabUrl,
                })
                if (values.wantedMode !== 'none') {
                    actions.sendCommand({ tool: 'session', command: { type: 'set-mode', mode: values.wantedMode } })
                }

                // A fresh content script knows nothing about the selectors the open form counts.
                sendSelectors()
                actions.setConnectionStatus('connected')
            },
            setWildcardHref: ({ href }) => {
                actions.sendCommand({ tool: 'heatmap', command: { type: 'set-wildcard-href', href } })
            },
            sendCommand: ({ message }) => {
                post(message)
            },
            setMode: ({ mode }) => {
                if (mode !== 'none') {
                    capturePageToolUsed(mode)
                }

                actions.sendCommand({ tool: 'session', command: { type: 'set-mode', mode } })
            },
            setTab: async ({ tabId, tabUrl }) => {
                // A single-page app changes the URL in the same document, so the page tools keep running there.
                if (tabId !== null && cache.port && cache.portTabId === tabId && tabUrl) {
                    actions.sendCommand({ tool: 'session', command: { type: 'set-href', href: tabUrl } })

                    const { port } = cache
                    // Firefox and Safari can keep the port open when the tab loads another page or goes back to one, so the
                    // panel asks the page which document it is.
                    if ((await readDocumentId(tabId)) === cache.documentId || cache.port !== port) {
                        return
                    }
                }

                actions.connectPage()
            },
            requestSelectorCount: async (_, breakpoint) => {
                await breakpoint(50)
                sendSelectors()
            },
            openHeatmapInPostHog: ({ shortId }) => {
                void openTab(values.projectUrl(urls.heatmap(shortId)))
            },
        }
    }),
    subscriptions(({ actions }) => ({
        // The project can change while the tools show, because every panel shows the project that was picked last.
        projectKey: (projectKey: string | null, previous: string | null | undefined) => {
            if (previous !== undefined && projectKey !== previous) {
                actions.connectPage()
            }
        },
    })),
    afterMount(({ actions }) => actions.connectPage()),
    beforeUnmount(({ cache }) => {
        cache.port?.disconnect()
        cache.port = null
    }),
])
