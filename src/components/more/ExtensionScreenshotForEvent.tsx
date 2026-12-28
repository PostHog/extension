import { useActions, useValues } from 'kea'

import { IconCamera } from '@posthog/icons'
import { Button, Callout, CalloutContent, CalloutDescription, Heading } from '@posthog/quill'

import { extensionMoreLogic } from '~/logics/panel/extensionMoreLogic'
import { ScreenshotEventPicker } from '~/shared/screenshot-upload/ScreenshotEventPicker'

/** Takes a screenshot of the page and adds it to an event definition, like the toolbar's "Screenshot for event". */
export function ExtensionScreenshotForEvent(): JSX.Element {
    const { moreState, screenshotEventName, screenshotPreview } = useValues(extensionMoreLogic)
    const { takeScreenshot, setScreenshotEventName, selectScreenshotEvent, uploadScreenshot, closeScreenshot } =
        useActions(extensionMoreLogic)
    const screenshot = moreState?.screenshot
    const selectedEvent = screenshot?.suggestions.find(({ id }) => id === screenshot.selectedEventId)

    return (
        <section className="flex flex-col gap-2">
            <Heading size="sm" render={<h4 />}>
                Screenshot for an event
            </Heading>
            {screenshot?.result?.status === 'uploaded' && (
                <Callout tone="success" role="status">
                    <CalloutContent>
                        <CalloutDescription>The screenshot is now on the event's definition.</CalloutDescription>
                    </CalloutContent>
                </Callout>
            )}
            {screenshot?.result?.status === 'failed' && (
                <Callout tone="destructive" role="alert">
                    <CalloutContent>
                        <CalloutDescription>Couldn't add the screenshot: {screenshot.result.error}</CalloutDescription>
                    </CalloutContent>
                </Callout>
            )}
            {screenshot?.open && screenshotPreview ? (
                <>
                    <img
                        src={screenshotPreview}
                        alt="Screenshot of the page"
                        className="w-full h-auto max-h-60 object-contain border rounded"
                    />
                    <ScreenshotEventPicker
                        events={screenshot.suggestions}
                        selected={selectedEvent ?? null}
                        query={screenshotEventName}
                        onSearch={setScreenshotEventName}
                        onSelect={({ id, name }) => selectScreenshotEvent(id, name)}
                        loading={screenshot.suggestionsLoading}
                        uploading={screenshot.uploading}
                        dataAttr="toolbar-extension-screenshot-event"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button
                            size="sm"
                            variant="outline"
                            disabledReason={screenshot.uploading ? 'Uploading…' : null}
                            onClick={closeScreenshot}
                        >
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            variant="primary"
                            loading={screenshot.uploading}
                            disabledReason={selectedEvent ? null : 'Pick an event first'}
                            onClick={uploadScreenshot}
                            data-attr="toolbar-extension-screenshot-upload"
                        >
                            Upload
                        </Button>
                    </div>
                </>
            ) : (
                <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    loading={!!screenshot?.taking}
                    disabledReason={moreState ? null : 'Connecting to the page…'}
                    onClick={takeScreenshot}
                    data-attr="toolbar-extension-screenshot-take"
                >
                    <IconCamera /> Take a screenshot of the page
                </Button>
            )}
        </section>
    )
}
