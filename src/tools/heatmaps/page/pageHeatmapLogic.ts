import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'
import type { PostHog } from 'posthog-js'

import { sessionLogic } from '~/lib/sessionLogic'
import type { HeatmapSaveResult, PageHeatmapState } from '~/messaging/pageProtocol'
import { currentPageLogic } from '~/page/currentPageLogic'
import { elementsLogic } from '~/tools/elements/page/elementsLogic'
import type { CountedHTMLElement } from '~/tools/elements/types'
import type { HeatmapVariantFilter, HeatmapVariantFlag } from '~/tools/heatmaps/heatmapVariantFilter'
import type {
    CommonFilters,
    HeatmapFilters,
    HeatmapFixedPositionMode,
    ScrollDepthPosthogJsError,
} from '~/tools/heatmaps/types'

import { heatmapCaptureLogic } from './heatmapCaptureLogic'
import type { CaptureProgress, CaptureSummary } from './heatmapCaptureLogic'
import { heatmapLogic } from './heatmapLogic'

export type PageHeatmapCommand =
    | { type: 'set-wildcard-href'; href: string }
    | { type: 'auto-wildcard-href' }
    | { type: 'set-auto-wildcard-enabled'; enabled: boolean }
    | { type: 'set-common-filters'; filters: CommonFilters }
    | { type: 'patch-heatmap-filters'; filters: Partial<HeatmapFilters> }
    | { type: 'set-clickmaps-enabled'; enabled: boolean }
    | { type: 'set-match-links-by-href'; matchLinksByHref: boolean }
    | { type: 'set-fixed-position-mode'; mode: HeatmapFixedPositionMode }
    | { type: 'set-color-palette'; palette: string | null }
    | { type: 'load-all-element-stats' }
    | { type: 'stop-loading-all-element-stats' }
    | { type: 'start-area-selection' }
    | { type: 'cancel-area-selection' }
    | { type: 'clear-area-filter' }
    | { type: 'highlight-counted-element'; index: number | null }
    | { type: 'select-counted-element'; index: number }
    | { type: 'save-heatmap' }
    | { type: 'set-variant-filter'; variantFilter: HeatmapVariantFilter | null }

const MAX_ELEMENT_TEXT_LENGTH = 255

type HeatmapFiltersState = Pick<
    PageHeatmapState,
    | 'wildcardHref'
    | 'autoWildcardEnabled'
    | 'wildcardHrefTooSpecific'
    | 'wildcardHrefEndsWithSlash'
    | 'commonFilters'
    | 'heatmapFilters'
    | 'heatmapColorPalette'
    | 'heatmapFixedPositionMode'
    | 'viewportRange'
    | 'rawHeatmapLoading'
>

type HeatmapClickmapState = Pick<
    PageHeatmapState,
    | 'heatmapsCollection'
    | 'scrollDepthPosthogJsError'
    | 'clickmapsEnabled'
    | 'clickmapLoading'
    | 'processingProgress'
    | 'matchLinksByHref'
    | 'countedElements'
    | 'clickCount'
    | 'canLoadMoreElementStats'
>

type HeatmapVariantState = Pick<PageHeatmapState, 'variantFilter' | 'variantFlags'>

type HeatmapAreaAndSaveState = Pick<
    PageHeatmapState,
    | 'loadedElementStatsCount'
    | 'loadingAllElementStats'
    | 'areaSelectionActive'
    | 'areaFilter'
    | 'savingHeatmap'
    | 'saveProgress'
    | 'saveResult'
>

type SaveOutcome = { status: 'saved'; shortId: string } | { status: 'failed'; error: string }

export interface pageHeatmapLogicValues {
    autoWildcardEnabled: boolean // currentPageLogic
    wildcardHref: string // currentPageLogic
    wildcardHrefEndsWithSlash: boolean // currentPageLogic
    wildcardHrefTooSpecific: boolean // currentPageLogic
    captureProgress: CaptureProgress | null // heatmapCaptureLogic
    captureResultLoading: boolean // heatmapCaptureLogic
    captureSummary: CaptureSummary | null // heatmapCaptureLogic
    areaSelectionActive: boolean // heatmapLogic
    canLoadMoreElementStats: boolean // heatmapLogic
    clickCount: number // heatmapLogic
    clickmapsEnabled: boolean // heatmapLogic
    commonFilters: CommonFilters // heatmapLogic
    countedElements: CountedHTMLElement[] // heatmapLogic
    elementStatsLoading: boolean // heatmapLogic
    elementsLoading: boolean // heatmapLogic
    heatmapAreaFilter: {
        element: HTMLElement
        selector: string | null
    } | null // heatmapLogic
    heatmapColorPalette: string | null // heatmapLogic
    heatmapFilters: HeatmapFilters // heatmapLogic
    heatmapFixedPositionMode: HeatmapFixedPositionMode // heatmapLogic
    heatmapVariantFilter: HeatmapVariantFilter | null // heatmapLogic
    heatmapVariantFlags: HeatmapVariantFlag[] // heatmapLogic
    loadedElementStatsCount: number // heatmapLogic
    loadingAllElementStats: boolean // heatmapLogic
    matchLinksByHref: boolean // heatmapLogic
    processingProgress: {
        processed: number
        total: number
    } | null // heatmapLogic
    rawHeatmapLoading: boolean // heatmapLogic
    scrollDepthPosthogJsError: ScrollDepthPosthogJsError // heatmapLogic
    viewportRange: {
        max: number
        min: number
    } // heatmapLogic
    posthog: PostHog | null // sessionLogic
    areaAndSaveState: HeatmapAreaAndSaveState
    clickmapState: HeatmapClickmapState
    countedElementInfos: PageHeatmapState['countedElements']
    filtersState: HeatmapFiltersState
    heatmapsCollection: PageHeatmapState['heatmapsCollection']
    pageState: PageHeatmapState
    saveOutcome: SaveOutcome | null
    saveResult: HeatmapSaveResult | null
    variantState: HeatmapVariantState
}

export interface pageHeatmapLogicActions {
    saveToPostHogFailure: (
        error: string,
        errorObject?: any
    ) => {
        error: string
        errorObject?: any
    } // heatmapCaptureLogic
    saveToPostHogSuccess: (
        captureResult: {
            id: string
            short_id: string
        },
        payload?: any
    ) => {
        captureResult: {
            id: string
            short_id: string
        }
        payload?: any
    } // heatmapCaptureLogic
    handleCommand: (command: PageHeatmapCommand) => {
        command: PageHeatmapCommand
    }
}

export interface pageHeatmapLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        heatmapsCollection: (posthog: PostHog | null) => PageHeatmapState['heatmapsCollection']
        countedElementInfos: (countedElements: CountedHTMLElement[]) => PageHeatmapState['countedElements']
        saveResult: (saveOutcome: SaveOutcome | null, captureSummary: CaptureSummary | null) => HeatmapSaveResult | null
        filtersState: (
            wildcardHref: string,
            autoWildcardEnabled: boolean,
            wildcardHrefTooSpecific: boolean,
            wildcardHrefEndsWithSlash: boolean,
            commonFilters: CommonFilters,
            heatmapFilters: HeatmapFilters,
            heatmapColorPalette: string | null,
            heatmapFixedPositionMode: HeatmapFixedPositionMode,
            viewportRange: {
                max: number
                min: number
            },
            rawHeatmapLoading: boolean
        ) => HeatmapFiltersState
        clickmapState: (
            heatmapsCollection: 'disabled' | 'enabled' | 'unknown' | 'unsupported',
            scrollDepthPosthogJsError: ScrollDepthPosthogJsError,
            clickmapsEnabled: boolean,
            elementStatsLoading: boolean,
            elementsLoading: boolean,
            processingProgress: {
                processed: number
                total: number
            } | null,
            matchLinksByHref: boolean,
            countedElementInfos: {
                count: number
                tagName: string
                text: string
            }[],
            clickCount: number,
            canLoadMoreElementStats: boolean
        ) => HeatmapClickmapState
        areaAndSaveState: (
            loadedElementStatsCount: number,
            loadingAllElementStats: boolean,
            areaSelectionActive: boolean,
            heatmapAreaFilter: {
                element: HTMLElement
                selector: string | null
            } | null,
            captureResultLoading: boolean,
            captureProgress: CaptureProgress | null,
            saveResult: HeatmapSaveResult | null
        ) => HeatmapAreaAndSaveState
        variantState: (
            heatmapVariantFilter: HeatmapVariantFilter | null,
            heatmapVariantFlags: HeatmapVariantFlag[]
        ) => HeatmapVariantState
        pageState: (
            filtersState: HeatmapFiltersState,
            clickmapState: HeatmapClickmapState,
            areaAndSaveState: HeatmapAreaAndSaveState,
            variantState: HeatmapVariantState
        ) => PageHeatmapState
    }
}

export type pageHeatmapLogicType = MakeLogicType<
    pageHeatmapLogicValues,
    pageHeatmapLogicActions,
    Record<string, any>,
    pageHeatmapLogicMeta
>

/** Runs in the content script, next to the heatmap logics. */
export const pageHeatmapLogic = kea<pageHeatmapLogicType>([
    path(['toolbar', 'extension', 'extensionPageHeatmapLogic']),
    connect(() => ({
        values: [
            currentPageLogic,
            ['wildcardHref', 'autoWildcardEnabled', 'wildcardHrefTooSpecific', 'wildcardHrefEndsWithSlash'],
            heatmapLogic,
            [
                'commonFilters',
                'heatmapFilters',
                'heatmapColorPalette',
                'heatmapFixedPositionMode',
                'viewportRange',
                'rawHeatmapLoading',
                'scrollDepthPosthogJsError',
                'clickmapsEnabled',
                'elementStatsLoading',
                'elementsLoading',
                'processingProgress',
                'matchLinksByHref',
                'countedElements',
                'clickCount',
                'canLoadMoreElementStats',
                'loadedElementStatsCount',
                'loadingAllElementStats',
                'areaSelectionActive',
                'heatmapAreaFilter',
                'heatmapVariantFilter',
                'heatmapVariantFlags',
            ],
            sessionLogic,
            ['posthog'],
            heatmapCaptureLogic,
            ['captureResultLoading', 'captureProgress', 'captureSummary'],
        ],
        actions: [heatmapCaptureLogic, ['saveToPostHogSuccess', 'saveToPostHogFailure']],
    })),
    actions({
        handleCommand: (command: PageHeatmapCommand) => ({ command }),
    }),
    reducers({
        saveOutcome: [
            null as SaveOutcome | null,
            {
                saveToPostHogSuccess: (_, { captureResult }) =>
                    captureResult ? { status: 'saved', shortId: captureResult.short_id } : null,
                saveToPostHogFailure: (_, { error }) => ({ status: 'failed', error }),
            },
        ],
    }),
    selectors({
        heatmapsCollection: [
            (s) => [s.posthog],
            (posthog: PostHog | null): PageHeatmapState['heatmapsCollection'] =>
                !posthog
                    ? 'unknown'
                    : !posthog.heatmaps
                      ? 'unsupported'
                      : posthog.heatmaps.isEnabled
                        ? 'enabled'
                        : 'disabled',
        ],
        // Reading `innerText` lays out the page, so it runs only when the counted elements change.
        countedElementInfos: [
            (s) => [s.countedElements],
            (countedElements: CountedHTMLElement[]): PageHeatmapState['countedElements'] =>
                countedElements.map(({ element, count }) => ({
                    text: element.innerText?.trim().substring(0, MAX_ELEMENT_TEXT_LENGTH) ?? '',
                    tagName: element.tagName.toLowerCase(),
                    count,
                })),
        ],
        saveResult: [
            (s) => [s.saveOutcome, s.captureSummary],
            (
                saveOutcome: SaveOutcome | null,
                captureSummary: { savedWidths: number; totalWidths: number } | null
            ): HeatmapSaveResult | null =>
                saveOutcome?.status === 'saved'
                    ? {
                          ...saveOutcome,
                          savedWidths: captureSummary?.savedWidths ?? 0,
                          totalWidths: captureSummary?.totalWidths ?? 0,
                      }
                    : saveOutcome,
        ],
        // kea types a selector with up to about a dozen inputs, so the slice comes from smaller ones.
        filtersState: [
            (s) => [
                s.wildcardHref,
                s.autoWildcardEnabled,
                s.wildcardHrefTooSpecific,
                s.wildcardHrefEndsWithSlash,
                s.commonFilters,
                s.heatmapFilters,
                s.heatmapColorPalette,
                s.heatmapFixedPositionMode,
                s.viewportRange,
                s.rawHeatmapLoading,
            ],
            (
                wildcardHref: string,
                autoWildcardEnabled: boolean,
                wildcardHrefTooSpecific: boolean,
                wildcardHrefEndsWithSlash: boolean,
                commonFilters: CommonFilters,
                heatmapFilters: HeatmapFilters,
                heatmapColorPalette: string | null,
                heatmapFixedPositionMode: HeatmapFixedPositionMode,
                viewportRange: { min: number; max: number },
                rawHeatmapLoading: boolean
            ): HeatmapFiltersState => ({
                wildcardHref,
                autoWildcardEnabled,
                wildcardHrefTooSpecific,
                wildcardHrefEndsWithSlash,
                commonFilters,
                heatmapFilters,
                heatmapColorPalette,
                heatmapFixedPositionMode,
                viewportRange,
                rawHeatmapLoading,
            }),
        ],
        clickmapState: [
            (s) => [
                s.heatmapsCollection,
                s.scrollDepthPosthogJsError,
                s.clickmapsEnabled,
                s.elementStatsLoading,
                s.elementsLoading,
                s.processingProgress,
                s.matchLinksByHref,
                s.countedElementInfos,
                s.clickCount,
                s.canLoadMoreElementStats,
            ],
            (
                heatmapsCollection: PageHeatmapState['heatmapsCollection'],
                scrollDepthPosthogJsError: ScrollDepthPosthogJsError,
                clickmapsEnabled: boolean,
                elementStatsLoading: boolean,
                elementsLoading: boolean,
                processingProgress: PageHeatmapState['processingProgress'],
                matchLinksByHref: boolean,
                countedElementInfos: PageHeatmapState['countedElements'],
                clickCount: number,
                canLoadMoreElementStats: boolean
            ): HeatmapClickmapState => ({
                heatmapsCollection,
                scrollDepthPosthogJsError,
                clickmapsEnabled,
                clickmapLoading: elementStatsLoading || elementsLoading,
                processingProgress,
                matchLinksByHref,
                countedElements: countedElementInfos,
                clickCount,
                canLoadMoreElementStats,
            }),
        ],
        areaAndSaveState: [
            (s) => [
                s.loadedElementStatsCount,
                s.loadingAllElementStats,
                s.areaSelectionActive,
                s.heatmapAreaFilter,
                s.captureResultLoading,
                s.captureProgress,
                s.saveResult,
            ],
            (
                loadedElementStatsCount: number,
                loadingAllElementStats: boolean,
                areaSelectionActive: boolean,
                heatmapAreaFilter: { element: HTMLElement; selector: string | null } | null,
                captureResultLoading: boolean,
                captureProgress: PageHeatmapState['saveProgress'],
                saveResult: HeatmapSaveResult | null
            ): HeatmapAreaAndSaveState => ({
                loadedElementStatsCount,
                loadingAllElementStats,
                areaSelectionActive,
                areaFilter: heatmapAreaFilter
                    ? { selector: heatmapAreaFilter.selector, tagName: heatmapAreaFilter.element.tagName.toLowerCase() }
                    : null,
                savingHeatmap: captureResultLoading,
                saveProgress: captureProgress,
                saveResult,
            }),
        ],
        variantState: [
            (s) => [s.heatmapVariantFilter, s.heatmapVariantFlags],
            (
                heatmapVariantFilter: HeatmapVariantFilter | null,
                heatmapVariantFlags: HeatmapVariantFlag[]
            ): HeatmapVariantState => ({
                variantFilter: heatmapVariantFilter,
                variantFlags: heatmapVariantFlags,
            }),
        ],
        pageState: [
            (s) => [s.filtersState, s.clickmapState, s.areaAndSaveState, s.variantState],
            (
                filtersState: HeatmapFiltersState,
                clickmapState: HeatmapClickmapState,
                areaAndSaveState: HeatmapAreaAndSaveState,
                variantState: HeatmapVariantState
            ): PageHeatmapState => ({
                ...filtersState,
                ...clickmapState,
                ...areaAndSaveState,
                ...variantState,
            }),
        ],
    }),
    listeners(({ values }) => ({
        handleCommand: ({ command }) => {
            const heatmap = heatmapLogic.actions
            const page = currentPageLogic.actions
            switch (command.type) {
                case 'set-wildcard-href':
                    page.setWildcardHref(command.href)
                    return
                case 'auto-wildcard-href':
                    page.autoWildcardHref()
                    return
                case 'set-auto-wildcard-enabled':
                    page.setAutoWildcardEnabled(command.enabled)
                    return
                case 'set-common-filters':
                    heatmap.setCommonFilters(command.filters)
                    return
                case 'patch-heatmap-filters':
                    heatmap.patchHeatmapFilters(command.filters)
                    return
                case 'set-clickmaps-enabled':
                    heatmap.toggleClickmapsEnabled(command.enabled)
                    return
                case 'set-match-links-by-href':
                    heatmap.setMatchLinksByHref(command.matchLinksByHref)
                    return
                case 'set-fixed-position-mode':
                    heatmap.setHeatmapFixedPositionMode(command.mode)
                    return
                case 'set-color-palette':
                    heatmap.setHeatmapColorPalette(command.palette)
                    return
                case 'load-all-element-stats':
                    heatmap.startLoadingAllElementStats()
                    return
                case 'stop-loading-all-element-stats':
                    heatmap.stopLoadingAllElementStats()
                    return
                case 'start-area-selection':
                    heatmap.startAreaSelection()
                    return
                case 'cancel-area-selection':
                    heatmap.cancelAreaSelection()
                    return
                case 'clear-area-filter':
                    heatmap.selectHeatmapAreaFilter(null)
                    return
                case 'highlight-counted-element':
                    elementsLogic.actions.setHighlightElement(
                        command.index === null ? null : (values.countedElements[command.index]?.element ?? null)
                    )
                    return
                case 'select-counted-element': {
                    const element = values.countedElements[command.index]?.element
                    if (element) {
                        element.scrollIntoView({ block: 'center', behavior: 'smooth' })
                        elementsLogic.actions.setSelectedElement(element)
                    }

                    return
                }
                case 'save-heatmap':
                    heatmapCaptureLogic.actions.saveToPostHog()
                    return
                case 'set-variant-filter':
                    heatmap.setHeatmapVariantFilter(command.variantFilter)
                    return
            }
        },
    })),
])
