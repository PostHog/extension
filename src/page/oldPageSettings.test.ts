import { removeOldPageSettings } from './oldPageSettings'

test("deletes the settings of earlier versions, and keeps today's and the website's own", () => {
    const oldKeys = [
        'posthogToolbarExtension.toolbar.more.piiMaskingEnabled',
        'posthogExtension.toolbar.extension.extensionPageMoreLogic.piiMaskingColor',
        'posthogExtension.toolbar.stats.currentPageLogic.autoWildcardEnabled',
        'posthogExtension.lib.components.heatmap.heatmapDataLogic.toolbar.heatmapFilters',
    ]
    const keptKeys = ['cart', 'posthogExtension.tools.more.pageMoreLogic.piiMaskingEnabled']
    for (const key of [...oldKeys, ...keptKeys]) {
        localStorage.setItem(key, 'true')
    }

    removeOldPageSettings(localStorage)

    expect(Object.keys(localStorage).sort()).toEqual(keptKeys)
})
