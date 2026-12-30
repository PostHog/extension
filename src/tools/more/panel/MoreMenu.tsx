import { Button, Card } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { PiiMasking } from '~/tools/masking/panel/PiiMasking'
import { ScreenshotForEvent } from '~/tools/screenshots/panel/ScreenshotForEvent'

import { DebugInfo } from './DebugInfo'

// Toolbar naming exception: the docs page and its campaign have this address.
const DOCS_URL = 'https://posthog.com/docs/toolbar?utm_medium=in-product&utm_campaign=toolbar-extension-help'

export function MoreMenu(): JSX.Element {
    return (
        <div className="flex flex-col gap-3">
            <Card className="p-3">
                <DebugInfo />
            </Card>
            <Card className="p-3">
                <PiiMasking />
            </Card>
            <Card className="p-3">
                <ScreenshotForEvent />
            </Card>
            <Button
                variant="link"
                size="sm"
                className="self-start"
                nativeButton={false}
                render={<LinkPrimitive to={DOCS_URL} target="_blank" />}
            >
                Docs
            </Button>
        </div>
    )
}
