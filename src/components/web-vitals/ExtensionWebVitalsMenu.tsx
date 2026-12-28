import { useActions, useValues } from 'kea'

import { IconExternal, IconRefresh } from '@posthog/icons'
import { Button } from '@posthog/quill'

import { ExtensionToolLoading } from '~/components/panel/ExtensionToolLoading'
import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { urls } from '~/shared/urls'
import { WebVitalsReport } from '~/shared/web-vitals/WebVitalsReport'

const WEB_VITALS_DOCS_URL = 'https://posthog.com/docs/web-analytics/web-vitals'

export function ExtensionWebVitalsMenu(): JSX.Element {
    const { webVitals } = useValues(extensionPageToolbarConnectionLogic)
    const { sendCommand } = useActions(extensionPageToolbarConnectionLogic)
    const { projectUrl } = useValues(extensionPanelLogic)

    if (!webVitals) {
        return <ExtensionToolLoading />
    }

    return (
        <div data-quill className="flex flex-col gap-4">
            <WebVitalsReport
                localWebVitals={webVitals.localWebVitals}
                remoteWebVitals={webVitals.remoteWebVitals}
                pathname={webVitals.pathname}
                autocaptureEnabled={webVitals.autocaptureEnabled}
                settingsUrl={projectUrl(urls.settings())}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-3 text-xs">
                    <Button
                        variant="link"
                        size="inline"
                        render={<LinkPrimitive to={projectUrl(urls.webAnalyticsWebVitals())} target="_blank" />}
                    >
                        View all metrics <IconExternal data-icon="inline-end" />
                    </Button>
                    <Button
                        variant="link"
                        size="inline"
                        render={<LinkPrimitive to={WEB_VITALS_DOCS_URL} target="_blank" />}
                    >
                        Web vitals docs <IconExternal data-icon="inline-end" />
                    </Button>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => sendCommand({ tool: 'web-vitals', command: { type: 'reload-web-vitals' } })}
                    data-attr="toolbar-extension-web-vitals-reload"
                >
                    <IconRefresh />
                    Reload
                </Button>
            </div>
        </div>
    )
}
