import { useActions, useValues } from 'kea'

import { IconExternal, IconRefresh } from '@posthog/icons'
import { Button } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { urls } from '~/lib/urls'
import { pageConnectionLogic } from '~/panel/pageConnectionLogic'
import { panelLogic } from '~/panel/panelLogic'
import { ToolLoading } from '~/panel/ToolLoading'

import { WebVitalsReport } from './WebVitalsReport'

const WEB_VITALS_DOCS_URL = 'https://posthog.com/docs/web-analytics/web-vitals'

export function WebVitalsMenu(): JSX.Element {
    const { webVitals } = useValues(pageConnectionLogic)
    const { sendCommand } = useActions(pageConnectionLogic)
    const { projectUrl } = useValues(panelLogic)

    if (!webVitals) {
        return <ToolLoading />
    }

    return (
        <div data-quill className="flex flex-col gap-3">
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
                    data-attr="web-vitals-reload"
                >
                    <IconRefresh />
                    Reload
                </Button>
            </div>
        </div>
    )
}
