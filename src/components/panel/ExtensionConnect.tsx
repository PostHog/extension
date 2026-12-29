import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Spinner } from '@posthog/quill'

import { extensionAuthLogic } from '~/logics/panel/extensionAuthLogic'

import { CONNECT_FAILURE_MESSAGES } from './connectFailureMessages'

/** Asks the person to connect, and waits while they do. */
export function ExtensionConnect(): JSX.Element {
    const { authenticating, failure } = useValues(extensionAuthLogic)
    const { authenticate } = useActions(extensionAuthLogic)

    if (authenticating) {
        return (
            <div data-quill className="flex items-center gap-2 text-muted-foreground text-xs">
                <Spinner />
                Connecting to PostHog…
            </div>
        )
    }

    return (
        <Callout tone={failure ? 'warning' : 'info'}>
            <CalloutContent>
                <CalloutDescription>
                    {failure
                        ? CONNECT_FAILURE_MESSAGES[failure]
                        : 'Connect to PostHog and choose the project of your website.'}
                </CalloutDescription>
            </CalloutContent>
            <CalloutActions>
                <Button variant="outline" onClick={() => authenticate(true)} data-attr="toolbar-extension-connect">
                    Connect
                </Button>
            </CalloutActions>
        </Callout>
    )
}
