import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Spinner } from '@posthog/quill'

import { AuthFailure, extensionAuthLogic } from '~/logics/panel/extensionAuthLogic'

import { ExtensionPageToolbarTools } from './ExtensionPageToolbarTools'

const FAILURE_MESSAGES: Record<AuthFailure, string> = {
    cancelled: "The sign-in window closed before it finished. Connect again to use the toolbar's tools on this page.",
    'page-unavailable': "PostHog's sign-in page didn't load. Check your connection, then connect again.",
    rejected: "Couldn't connect the toolbar to this project. Connect again.",
    'not-one-project': 'The toolbar works with one project at a time. Connect again and choose only this project.',
    'other-project':
        'You chose a different project from the one this panel shows. Connect again and choose this project, or switch to the other project in the settings.',
    'unregistered-extension':
        "This copy of the extension can't sign in, because its ID is different from the one in the Chrome Web Store.",
    'no-answer': "Couldn't start the sign-in. Close this panel, open it again, then connect.",
}

export function ExtensionPageToolbar(): JSX.Element {
    const { authStatus, failure } = useValues(extensionAuthLogic)
    const { authenticate } = useActions(extensionAuthLogic)

    if (authStatus === 'authenticated') {
        return <ExtensionPageToolbarTools />
    }
    if (authStatus === 'signed-out' || authStatus === 'failed') {
        return (
            <Callout tone={failure ? 'warning' : 'info'}>
                <CalloutContent>
                    <CalloutDescription>
                        {failure
                            ? FAILURE_MESSAGES[failure]
                            : 'Connect the toolbar to this project to use its tools on this page.'}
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
    return (
        <div data-quill className="flex items-center gap-2 text-muted-foreground text-xs">
            <Spinner />
            Connecting the toolbar to this project…
        </div>
    )
}
