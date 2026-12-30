import { Button, Card } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { ExtensionPiiMasking } from '~/tools/masking/panel/ExtensionPiiMasking'
import { ExtensionScreenshotForEvent } from '~/tools/screenshots/panel/ExtensionScreenshotForEvent'

import { ExtensionDebugInfo } from './ExtensionDebugInfo'

const TOOLBAR_DOCS_URL = 'https://posthog.com/docs/toolbar?utm_medium=in-product&utm_campaign=toolbar-extension-help'

export function ExtensionMoreMenu(): JSX.Element {
    return (
        <div className="flex flex-col gap-3">
            <Card className="p-3">
                <ExtensionDebugInfo />
            </Card>
            <Card className="p-3">
                <ExtensionPiiMasking />
            </Card>
            <Card className="p-3">
                <ExtensionScreenshotForEvent />
            </Card>
            <Button
                variant="link"
                size="sm"
                className="self-start"
                nativeButton={false}
                render={<LinkPrimitive to={TOOLBAR_DOCS_URL} target="_blank" />}
            >
                Docs
            </Button>
        </div>
    )
}
