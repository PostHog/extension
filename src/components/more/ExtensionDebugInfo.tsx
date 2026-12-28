import { useActions, useValues } from 'kea'

import { IconCheck, IconRefresh, IconX } from '@posthog/icons'
import { Button, Spinner, Heading } from '@posthog/quill'

import { NoPagePosthogBanner } from '~/components/panel/NoPagePosthogBanner'
import { extensionMoreLogic } from '~/logics/panel/extensionMoreLogic'

function DebugInfoRow({ label, value }: { label: string; value: string | boolean | number | null }): JSX.Element {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="m-0 min-w-0 truncate text-right" translate="no">
                {typeof value === 'boolean' ? (
                    value ? (
                        <IconCheck className="ms-auto size-4 text-success-foreground" aria-label="On" />
                    ) : (
                        <IconX className="ms-auto size-4 text-destructive-foreground" aria-label="Off" />
                    )
                ) : (
                    (value ?? 'Unknown')
                )}
            </dd>
        </>
    )
}

/** The posthog-js settings the toolbar's "Debug info" menu shows. */
export function ExtensionDebugInfo(): JSX.Element {
    const { moreState } = useValues(extensionMoreLogic)
    const { sendMoreCommand, openSessionRecording } = useActions(extensionMoreLogic)
    const debugInfo = moreState?.debugInfo ?? null
    const loading = !moreState || moreState.debugInfoLoading

    return (
        <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
                <Heading size="sm" render={<h4 />}>
                    Debug info
                </Heading>
                <Button
                    size="icon-sm"
                    aria-label="Read the page's settings again"
                    tooltip="Read the page's settings again"
                    loading={loading}
                    onClick={() => sendMoreCommand({ type: 'reload-debug-info' })}
                    data-attr="toolbar-extension-debug-info-reload"
                >
                    <IconRefresh />
                </Button>
            </div>
            {debugInfo ? (
                <>
                    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
                        <DebugInfoRow label="posthog-js version" value={debugInfo.version} />
                        <DebugInfoRow label="API host" value={debugInfo.apiHost} />
                        <DebugInfoRow label="UI host" value={debugInfo.uiHost ?? 'Not set'} />
                        <DebugInfoRow label="Autocapture" value={debugInfo.autocapture} />
                        <DebugInfoRow label="Rageclicks" value={debugInfo.rageclicks} />
                        <DebugInfoRow label="Dead clicks" value={debugInfo.deadClicks} />
                        <DebugInfoRow label="Heatmaps" value={debugInfo.heatmaps} />
                        <DebugInfoRow label="Surveys" value={debugInfo.surveysCount} />
                        <DebugInfoRow label="Session recording" value={debugInfo.sessionRecordingStarted} />
                        <DebugInfoRow label="Session recording status" value={debugInfo.sessionRecordingStatus} />
                    </dl>
                    <Button
                        variant="outline"
                        className="w-full"
                        disabledReason={
                            debugInfo.sessionReplayUrl ? null : "The page's posthog-js has no session recording URL"
                        }
                        onClick={() => debugInfo.sessionReplayUrl && openSessionRecording(debugInfo.sessionReplayUrl)}
                        data-attr="toolbar-extension-view-session-recording"
                    >
                        View current session recording
                    </Button>
                </>
            ) : loading ? (
                <div className="flex justify-center p-2">
                    <Spinner />
                </div>
            ) : (
                <NoPagePosthogBanner consequence="there is no debug info." />
            )}
        </section>
    )
}
