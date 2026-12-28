import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Spinner } from '@posthog/quill'

import { Logo } from '~/lib/brand'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import type { ExtensionPanelState, UnsupportedPageReason } from '~/logics/panel/extensionPanelState'
import { urls } from '~/shared/urls'

import { ExtensionAuthorizedUrlLinks } from './ExtensionAuthorizedUrlLinks'
import { ExtensionPageToolbar } from './ExtensionPageToolbar'
import { ExtensionPanelSettings } from './ExtensionPanelSettings'

const UNSUPPORTED_PAGE_MESSAGES: Record<UnsupportedPageReason, string> = {
    'browser-page': "The toolbar can't run on this page. Open your website to use it.",
    'insecure-page': 'The toolbar needs a secure page. Open the https version of this site.',
    'extension-store': "Browsers don't let extensions run on this page. Open your website to use the toolbar.",
}

function ExtensionPanelBody({ panelState }: { panelState: ExtensionPanelState }): JSX.Element {
    const { uiHost, user } = useValues(extensionPanelLogic)
    const { requestHostPermission, openPostHogPath, openProjectPath, retry } = useActions(extensionPanelLogic)
    const host = new URL(uiHost).host
    const projectName = user?.team.name ?? 'this project'

    switch (panelState.kind) {
        case 'checking':
            return (
                <div data-quill className="flex items-center gap-2 text-muted-foreground text-xs">
                    <Spinner />
                    Checking access…
                </div>
            )
        case 'unsupported-page':
            return (
                <>
                    <Callout tone="info">
                        <CalloutContent>
                            <CalloutDescription>{UNSUPPORTED_PAGE_MESSAGES[panelState.reason]}</CalloutDescription>
                        </CalloutContent>
                    </Callout>
                    <ExtensionAuthorizedUrlLinks />
                </>
            )
        case 'host-permission-needed':
            return (
                <Callout tone="info">
                    <CalloutContent>
                        <CalloutDescription>
                            Allow the extension to use your PostHog login on {host}.
                        </CalloutDescription>
                    </CalloutContent>
                    <CalloutActions>
                        <Button
                            variant="outline"
                            onClick={requestHostPermission}
                            data-attr="toolbar-extension-allow-host"
                        >
                            Allow access
                        </Button>
                    </CalloutActions>
                </Callout>
            )
        case 'signed-out':
            return (
                <Callout tone="info">
                    <CalloutContent>
                        <CalloutDescription>
                            Log in to PostHog on {host}, then come back to this tab.
                        </CalloutDescription>
                    </CalloutContent>
                    <CalloutActions>
                        <Button
                            variant="outline"
                            onClick={() => openPostHogPath('/login')}
                            data-attr="toolbar-extension-log-in"
                        >
                            Log in
                        </Button>
                    </CalloutActions>
                </Callout>
            )
        case 'no-toolbar-access':
            return (
                <Callout tone="warning">
                    <CalloutContent>
                        <CalloutDescription>
                            You don't have toolbar access in {projectName}. Ask a project admin for access, or switch to
                            another project.
                        </CalloutDescription>
                    </CalloutContent>
                </Callout>
            )
        case 'unauthorized-url':
            return (
                <>
                    <Callout tone="warning">
                        <CalloutContent>
                            <CalloutDescription>
                                {panelState.origin} isn't an authorized URL for {projectName}. If you own and control
                                this website, add it to use the toolbar here.
                            </CalloutDescription>
                        </CalloutContent>
                        <CalloutActions>
                            <Button
                                variant="outline"
                                onClick={() => openProjectPath(urls.settings('project-toolbar', 'authorized-urls'))}
                                data-attr="toolbar-extension-authorized-urls"
                            >
                                Open authorized URLs
                            </Button>
                        </CalloutActions>
                    </Callout>
                    <ExtensionAuthorizedUrlLinks />
                </>
            )
        case 'posthog-app':
            return (
                <>
                    <Callout tone="info">
                        <CalloutContent>
                            <CalloutDescription>
                                This is PostHog, not your website. Open your website to use the toolbar on it.
                            </CalloutDescription>
                        </CalloutContent>
                    </Callout>
                    <ExtensionAuthorizedUrlLinks />
                </>
            )
        case 'error':
            return (
                <Callout tone="destructive" role="alert">
                    <CalloutContent>
                        <CalloutDescription>
                            Couldn't reach PostHog on {host}. Check your connection and try again.
                        </CalloutDescription>
                    </CalloutContent>
                    <CalloutActions>
                        <Button variant="outline" onClick={retry} data-attr="toolbar-extension-retry">
                            Try again
                        </Button>
                    </CalloutActions>
                </Callout>
            )
        case 'ready':
            return <ExtensionPageToolbar />
    }
}

export function ExtensionPanel(): JSX.Element {
    const { panelState } = useValues(extensionPanelLogic)

    return (
        <div data-quill className="flex min-h-screen flex-col gap-3 p-3">
            <h1 className="m-0 flex">
                <Logo size="xs" title="PostHog" />
            </h1>
            <ExtensionPanelBody panelState={panelState} />
            <ExtensionPanelSettings />
        </div>
    )
}
