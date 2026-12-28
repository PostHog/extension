import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutContent, CalloutDescription, Card, Spinner } from '@posthog/quill'

import { capturePageToolUsed } from '~/browser/extensionTelemetry'
import { ExtensionInspectedElement } from '~/components/elements/ExtensionInspectedElement'
import type { PageHeatmapCommand } from '~/logics/page/extensionPageHeatmapLogic'
import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import type { PageToolbarHeatmapState } from '~/messaging/pageToolbarBridge'
import { ClickmapSection } from '~/shared/stats/ClickmapSection'
import { HeatmapFilterBar } from '~/shared/stats/HeatmapFilterBar'
import { HeatmapSection } from '~/shared/stats/HeatmapSection'
import { urls } from '~/shared/urls'

function HeatmapSaveResultMessage({ heatmap }: { heatmap: PageToolbarHeatmapState }): JSX.Element | null {
    const { openHeatmapInPostHog } = useActions(extensionPageToolbarConnectionLogic)
    const result = heatmap.saveResult
    if (!result || heatmap.savingHeatmap) {
        return null
    }
    if (result.status === 'failed') {
        return (
            <Callout tone="destructive">
                <CalloutContent>
                    <CalloutDescription>Couldn't save this heatmap. {result.error}</CalloutDescription>
                </CalloutContent>
            </Callout>
        )
    }
    const allWidths = result.savedWidths === result.totalWidths

    return (
        <Callout tone={allWidths ? 'success' : 'warning'}>
            <CalloutContent>
                <CalloutDescription>
                    {allWidths
                        ? 'Heatmap saved.'
                        : result.savedWidths === 0
                          ? 'Heatmap saved at your current window width only.'
                          : `Heatmap saved with ${result.savedWidths} of ${result.totalWidths} page widths.`}
                </CalloutDescription>
                <Button
                    size="sm"
                    variant="outline"
                    className="self-start"
                    onClick={() => openHeatmapInPostHog(result.shortId)}
                    data-attr="toolbar-extension-open-saved-heatmap"
                >
                    Open in PostHog
                </Button>
            </CalloutContent>
        </Callout>
    )
}

export function ExtensionHeatmapMenu(): JSX.Element {
    const { projectUrl } = useValues(extensionPanelLogic)
    const { heatmap, wildcardHrefDraft } = useValues(extensionPageToolbarConnectionLogic)
    const { sendCommand, setWildcardHref } = useActions(extensionPageToolbarConnectionLogic)
    const sendHeatmapCommand = (command: PageHeatmapCommand): void => sendCommand({ tool: 'heatmap', command })

    if (!heatmap) {
        return (
            <div className="flex items-center gap-2 text-muted-foreground">
                <Spinner />
                Loading the heatmap…
            </div>
        )
    }

    return (
        <div className="flex min-w-0 flex-col gap-3">
            <HeatmapFilterBar
                wildcardHref={wildcardHrefDraft ?? heatmap.wildcardHref}
                autoWildcardEnabled={heatmap.autoWildcardEnabled}
                wildcardHrefTooSpecific={heatmap.wildcardHrefTooSpecific}
                wildcardHrefEndsWithSlash={heatmap.wildcardHrefEndsWithSlash}
                onChangeUrl={setWildcardHref}
                onAddWildcards={() => sendHeatmapCommand({ type: 'auto-wildcard-href' })}
                onChangeAutoWildcard={(enabled) => sendHeatmapCommand({ type: 'set-auto-wildcard-enabled', enabled })}
                wildcardDataAttr="toolbar-extension-heatmap-wildcard"
                commonFilters={heatmap.commonFilters}
                onChangeFilters={(filters) => sendHeatmapCommand({ type: 'set-common-filters', filters })}
                variants={{
                    variantFilter: heatmap.variantFilter,
                    variantFlags: heatmap.variantFlags,
                    variantFilterGate: heatmap.variantFilterGate,
                    onChange: (variantFilter) => {
                        capturePageToolUsed('heatmap-variant-filter', { enabled: !!variantFilter })
                        sendHeatmapCommand({ type: 'set-variant-filter', variantFilter })
                    },
                    'data-attr': 'toolbar-extension-heatmap-variant-filter',
                }}
                areaSelectionActive={heatmap.areaSelectionActive}
                areaFilter={heatmap.areaFilter}
                areaDataAttr="toolbar-extension-heatmap-area-filter"
                onToggleArea={() =>
                    sendHeatmapCommand({
                        type: heatmap.areaSelectionActive ? 'cancel-area-selection' : 'start-area-selection',
                    })
                }
                onClearArea={() => sendHeatmapCommand({ type: 'clear-area-filter' })}
            />
            <Card className="p-3">
                <HeatmapSection
                    collection={heatmap.heatmapsCollection}
                    settingsUrl={projectUrl(urls.settings('environment-heatmaps', 'heatmaps'))}
                    loading={heatmap.rawHeatmapLoading}
                    heatmapFilters={heatmap.heatmapFilters}
                    patchHeatmapFilters={(filters) => sendHeatmapCommand({ type: 'patch-heatmap-filters', filters })}
                    viewportRange={heatmap.viewportRange}
                    heatmapColorPalette={heatmap.heatmapColorPalette}
                    setHeatmapColorPalette={(palette) => sendHeatmapCommand({ type: 'set-color-palette', palette })}
                    heatmapFixedPositionMode={heatmap.heatmapFixedPositionMode}
                    setHeatmapFixedPositionMode={(mode) =>
                        sendHeatmapCommand({ type: 'set-fixed-position-mode', mode })
                    }
                    scrollDepthPosthogJsError={heatmap.scrollDepthPosthogJsError}
                    saving={heatmap.savingHeatmap}
                    progress={heatmap.saveProgress}
                    onSave={() => {
                        capturePageToolUsed('save-heatmap')
                        sendHeatmapCommand({ type: 'save-heatmap' })
                    }}
                    toggleDataAttr="toolbar-extension-heatmap-canvas-toggle"
                    saveDataAttr="toolbar-extension-heatmap-save"
                >
                    <HeatmapSaveResultMessage heatmap={heatmap} />
                </HeatmapSection>
            </Card>
            <Card className="p-3">
                <ClickmapSection
                    enabled={heatmap.clickmapsEnabled}
                    onToggle={(enabled) => sendHeatmapCommand({ type: 'set-clickmaps-enabled', enabled })}
                    loading={heatmap.clickmapLoading}
                    processingProgress={heatmap.processingProgress}
                    matchLinksByHref={heatmap.matchLinksByHref}
                    onMatchLinksChange={(matchLinksByHref) =>
                        sendHeatmapCommand({ type: 'set-match-links-by-href', matchLinksByHref })
                    }
                    countedElements={heatmap.countedElements}
                    clickCount={heatmap.clickCount}
                    canLoadMoreElementStats={heatmap.canLoadMoreElementStats}
                    loadedElementStatsCount={heatmap.loadedElementStatsCount}
                    loadingAllElementStats={heatmap.loadingAllElementStats}
                    onToggleLoadAll={() =>
                        sendHeatmapCommand({
                            type: heatmap.loadingAllElementStats
                                ? 'stop-loading-all-element-stats'
                                : 'load-all-element-stats',
                        })
                    }
                    onSelect={(index) => sendHeatmapCommand({ type: 'select-counted-element', index })}
                    onHighlight={(index) => sendHeatmapCommand({ type: 'highlight-counted-element', index })}
                    toggleDataAttr="toolbar-extension-clickmap-toggle"
                    loadAllDataAttr="toolbar-extension-clickmap-load-all"
                >
                    <ExtensionInspectedElement />
                </ClickmapSection>
            </Card>
        </div>
    )
}
