import { MakeLogicType, actions, afterMount, connect, kea, listeners, path, props, reducers, selectors } from 'kea'

import { sessionLogic } from '~/lib/sessionLogic'
import type { PagePosthogBridge } from '~/messaging/pagePosthogBridge'
import type {
    InspectedElementInfo,
    PageToolCommands,
    PageToolName,
    PageCommand,
    PageInspectState,
    PageMode,
    PageState,
} from '~/messaging/pageProtocol'
import { actionsLogic } from '~/tools/actions/page/actionsLogic'
import { actionsTabLogic } from '~/tools/actions/page/actionsTabLogic'
import { pageActionsLogic } from '~/tools/actions/page/pageActionsLogic'
import { elementsLogic } from '~/tools/elements/page/elementsLogic'
import { SelectorMatchCounts, countSelectorMatches } from '~/tools/elements/SelectorCountContext'
import type { FragileSelectorResult } from '~/tools/elements/selectorQuality'
import type { ElementWithMetadata } from '~/tools/elements/types'
import { EMPTY_PAGE_EVENTS_STATE, pageEventsLogic } from '~/tools/events/page/pageEventsLogic'
import { experimentsTabLogic } from '~/tools/experiments/page/experimentsTabLogic'
import { pageExperimentsLogic } from '~/tools/experiments/page/pageExperimentsLogic'
import { pageFlagsLogic } from '~/tools/flags/page/pageFlagsLogic'
import { heatmapLogic } from '~/tools/heatmaps/page/heatmapLogic'
import { pageHeatmapLogic } from '~/tools/heatmaps/page/pageHeatmapLogic'
import { pageMoreLogic } from '~/tools/more/page/pageMoreLogic'
import { pageWebVitalsLogic, getPageWebVitalsState } from '~/tools/web-vitals/page/pageWebVitalsLogic'

import { currentPageLogic } from './currentPageLogic'
import { visibleMenuLogic } from './visibleMenuLogic'

export type PageSessionCommand = { type: 'set-mode'; mode: PageMode } | { type: 'set-href'; href: string }

export type PageInspectCommand = { type: 'clear-selected-element' }

export type PageSelectorsCommand = { type: 'count-selectors'; selectors: string[] }

export interface PageLogicProps {
    /** Null when the page has no `window.posthog`. */
    posthogBridge: PagePosthogBridge | null
}

type PanelMenuMode = Extract<PageMode, 'flags' | 'events' | 'web-vitals' | 'more'>

const PANEL_MENU_MODES: PanelMenuMode[] = ['flags', 'events', 'web-vitals', 'more']

// The panel asks about the selectors its open form shows, so a short list covers it.
const MAX_COUNTED_SELECTORS = 20

// Recounts the selectors once the page stops changing for this long.
const SELECTOR_RECOUNT_DEBOUNCE_MS = 300

function countMatches(selectors: string[]): Record<string, SelectorMatchCounts | null> {
    return Object.fromEntries(selectors.map((selector) => [selector, countSelectorMatches(selector)]))
}

function inspectedElementInfo(meta: ElementWithMetadata | null): InspectedElementInfo | null {
    if (!meta) {
        return null
    }

    return {
        tagName: meta.element.tagName.toLowerCase(),
        actionStep: meta.actionStep ?? null,
        stats: meta.position
            ? {
                  count: meta.count ?? 0,
                  clickCount: meta.clickCount ?? 0,
                  rageclickCount: meta.rageclickCount ?? 0,
                  deadclickCount: meta.deadclickCount ?? 0,
                  rank: meta.position,
              }
            : null,
        actions: (meta.actions ?? []).map(({ action }) => ({ id: action.id, name: action.name ?? null })),
    }
}

export interface pageLogicValues {
    buttonActionsVisible: boolean // actionsTabLogic
    activeMeta:
        | (ElementWithMetadata & {
              selectorQuality: FragileSelectorResult | null
          })
        | null // elementsLogic
    activeMetaIsSelected: boolean // elementsLogic
    inspectEnabled: boolean // elementsLogic
    selectedElement: HTMLElement | null // elementsLogic
    buttonExperimentsVisible: boolean // experimentsTabLogic
    heatmapEnabled: boolean // heatmapLogic
    countedSelectors: string[]
    inspectState: PageInspectState
    mode: PageMode
    openMenu: PanelMenuMode | null
    selectorCounts: Record<string, SelectorMatchCounts | null>
}

export interface pageLogicActions {
    handleCommand: (message: PageCommand) => {
        message: PageCommand
    }
    recountSelectors: () => {
        value: true
    }
    setCountedSelectors: (selectors: string[]) => {
        selectors: string[]
    }
    setMode: (mode: PageMode) => {
        mode: PageMode
    }
}

export interface pageLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        mode: (
            buttonActionsVisible: boolean,
            buttonExperimentsVisible: boolean,
            openMenu: PanelMenuMode | null,
            inspectEnabled: boolean,
            heatmapEnabled: boolean
        ) => PageMode
        inspectState: (
            activeMeta:
                | (ElementWithMetadata & {
                      selectorQuality: FragileSelectorResult | null
                  })
                | null,
            activeMetaIsSelected: boolean
        ) => PageInspectState
    }
}

export type pageLogicType = MakeLogicType<pageLogicValues, pageLogicActions, PageLogicProps, pageLogicMeta>

/** Runs in the content script. Mount it after `sessionLogic`, because the connected logics read its session. */
export const pageLogic = kea<pageLogicType>([
    path(['toolbar', 'extension', 'extensionPageToolbarLogic']),
    props({} as PageLogicProps),
    connect(() => ({
        values: [
            elementsLogic,
            ['inspectEnabled', 'activeMeta', 'activeMetaIsSelected', 'selectedElement'],
            heatmapLogic,
            ['heatmapEnabled'],
            actionsTabLogic,
            ['buttonActionsVisible'],
            experimentsTabLogic,
            ['buttonExperimentsVisible'],
        ],
        logic: [
            pageHeatmapLogic,
            pageActionsLogic,
            pageFlagsLogic,
            pageWebVitalsLogic,
            pageExperimentsLogic,
            visibleMenuLogic,
        ],
    })),
    actions({
        handleCommand: (message: PageCommand) => ({ message }),
        setMode: (mode: PageMode) => ({ mode }),
        setCountedSelectors: (selectors: string[]) => ({ selectors }),
        recountSelectors: true,
    }),
    reducers({
        // The panel-only menus. The other modes live in the logics that draw on the page.
        openMenu: [
            null as PanelMenuMode | null,
            {
                setMode: (_, { mode }) =>
                    PANEL_MENU_MODES.includes(mode as PanelMenuMode) ? (mode as PanelMenuMode) : null,
            },
        ],
        countedSelectors: [[] as string[], { setCountedSelectors: (_, { selectors }) => selectors }],
        selectorCounts: [
            {} as Record<string, SelectorMatchCounts | null>,
            {
                setCountedSelectors: (_, { selectors }) => countMatches(selectors),
                recountSelectors: (counts) => countMatches(Object.keys(counts)),
            },
        ],
    }),
    selectors({
        mode: [
            (s) => [s.buttonActionsVisible, s.buttonExperimentsVisible, s.openMenu, s.inspectEnabled, s.heatmapEnabled],
            (
                buttonActionsVisible: boolean,
                buttonExperimentsVisible: boolean,
                openMenu: PanelMenuMode | null,
                inspectEnabled: boolean,
                heatmapEnabled: boolean
            ): PageMode =>
                // Actions and experiments come first, because picking an element for them turns inspect on too.
                buttonActionsVisible
                    ? 'actions'
                    : buttonExperimentsVisible
                      ? 'experiments'
                      : openMenu
                        ? openMenu
                        : inspectEnabled
                          ? 'inspect'
                          : heatmapEnabled
                            ? 'heatmap'
                            : 'none',
        ],
        inspectState: [
            (s) => [s.activeMeta, s.activeMetaIsSelected],
            (activeMeta: ElementWithMetadata | null, activeMetaIsSelected: boolean): PageInspectState => ({
                element: inspectedElementInfo(activeMeta),
                isSelected: activeMetaIsSelected,
            }),
        ],
    }),
    listeners(({ actions, values, props, cache }) => ({
        setMode: ({ mode }) => {
            // One tool draws on the page at a time.
            elementsLogic.actions.disableInspect()
            heatmapLogic.actions.disableHeatmap()
            actionsTabLogic.actions.inspectForElementWithIndex(null)
            actionsTabLogic.actions.hideButtonActions()
            if (values.buttonExperimentsVisible) {
                pageExperimentsLogic.actions.closeExperiments()
            }

            pageEventsLogic.findMounted()?.actions.setOpen(mode === 'events')
            // Each tool loads its data the first time it opens, and keeps it while the page tools run.
            const firstOpen = !cache.openedModes.has(mode)
            cache.openedModes.add(mode)
            if (mode === 'inspect') {
                elementsLogic.actions.enableInspect()
            } else if (mode === 'heatmap') {
                heatmapLogic.actions.enableHeatmap()
            } else if (mode === 'actions') {
                actionsTabLogic.actions.showButtonActions()
                if (firstOpen) {
                    actionsLogic.actions.getActions()
                }
            } else if (mode === 'experiments') {
                // experimentsTabLogic loads the list when it mounts with the page tools.
                experimentsTabLogic.actions.showButtonExperiments()
            } else if (mode === 'flags') {
                if (firstOpen) {
                    pageFlagsLogic.actions.openFlags()
                }
            } else if (mode === 'events') {
                // The debugger stays mounted once it opens, and keeps collecting events.
                if (!pageEventsLogic.findMounted()) {
                    pageEventsLogic({ posthogBridge: props.posthogBridge }).mount()
                }
            } else if (mode === 'web-vitals') {
                pageWebVitalsLogic.actions.openWebVitals()
            } else if (mode === 'more') {
                pageMoreLogic.findMounted()?.actions.openMore()
            }
        },
        handleCommand: ({ message }) => {
            const handlers: { [Tool in PageToolName]: (command: PageToolCommands[Tool]) => void } = {
                session: (command) => {
                    if (command.type === 'set-mode') {
                        actions.setMode(command.mode)
                    } else {
                        currentPageLogic.actions.setHref(command.href)
                    }
                },
                inspect: () => elementsLogic.actions.setSelectedElement(null),
                selectors: (command) => actions.setCountedSelectors(command.selectors.slice(-MAX_COUNTED_SELECTORS)),
                heatmap: (command) => pageHeatmapLogic.actions.handleCommand(command),
                actions: (command) => {
                    if (command.type === 'new-action') {
                        // Switching modes clears the selection, so read the element first.
                        const element = command.fromSelectedElement ? values.selectedElement : null
                        actions.setMode('actions')
                        actionsTabLogic.actions.newAction(element ?? undefined)
                        return
                    }

                    pageActionsLogic.actions.handleCommand(command)
                },
                flags: (command) => pageFlagsLogic.actions.handleCommand(command),
                events: (command) => pageEventsLogic.findMounted()?.actions.handleCommand(command),
                'web-vitals': () => pageWebVitalsLogic.actions.reloadWebVitals(),
                more: (command) => pageMoreLogic.findMounted()?.actions.handleCommand(command),
                experiments: (command) => pageExperimentsLogic.actions.handleCommand(command),
            }
            ;(handlers[message.tool] as (command: PageCommand['command']) => void)(message.command)
        },
    })),
    afterMount(({ actions, values, cache }) => {
        cache.openedModes = new Set<PageMode>()
        cache.disposables.add(() => {
            let timeout: ReturnType<typeof setTimeout> | undefined
            const observer = new MutationObserver(() => {
                if (values.countedSelectors.length === 0) {
                    return
                }

                clearTimeout(timeout)
                timeout = setTimeout(actions.recountSelectors, SELECTOR_RECOUNT_DEBOUNCE_MS)
            })
            observer.observe(document.body, { childList: true, subtree: true, attributes: true })
            return () => {
                clearTimeout(timeout)
                observer.disconnect()
            }
        }, 'selectorRecount')
    }),
])

/** Every slice comes from a memoized selector, so the host posts only the slices whose reference changed. */
export function readPageState(): PageState {
    const { mode, inspectState, selectorCounts } = pageLogic.values
    return {
        mode,
        wasRequestDenied: sessionLogic.values.wasRequestDenied,
        inspect: inspectState,
        selectorCounts,
        heatmap: pageHeatmapLogic.values.pageState,
        actions: pageActionsLogic.values.pageState,
        flags: pageFlagsLogic.values.pageState,
        events: pageEventsLogic.findMounted()?.values.pageState ?? EMPTY_PAGE_EVENTS_STATE,
        webVitals: getPageWebVitalsState(pageWebVitalsLogic.values.posthog),
        experiments: pageExperimentsLogic.values.pageState,
        more: pageMoreLogic.values.pageState,
    }
}
