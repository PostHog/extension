import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Spinner } from '@posthog/quill'

import { connectSites } from '~/browser/siteAccess'
import { Logo } from '~/lib/brand'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import type { ExtensionPanelState, UnsupportedPageReason } from '~/logics/panel/extensionPanelState'
import { urls } from '~/shared/urls'

import { ExtensionAuthorizedUrlLinks } from './ExtensionAuthorizedUrlLinks'
import { ExtensionConnect } from './ExtensionConnect'
import { ExtensionPageToolbarTools } from './ExtensionPageToolbarTools'
import { ExtensionPanelSettings } from './ExtensionPanelSettings'
import { UsageDataQuestion } from './UsageDataQuestion'

const UNSUPPORTED_PAGE_MESSAGES: Record<UnsupportedPageReason, string> = {
    'browser-page': "The extension can't run on this page. Open your website to use it.",
    'insecure-page': 'The extension needs a secure page. Open the https version of this site.',
    'extension-store': "Browsers don't let extensions run on this page. Open your website to use the tools.",
}

function UncoveredUrls(): JSX.Element | null {
    const { siteAccess } = useValues(extensionPanelLogic)

    return siteAccess?.uncoveredUrls.length ? (
        <Callout tone="warning">
            <CalloutContent>
                <CalloutDescription>
                    The extension can't ask for access to {siteAccess.uncoveredUrls.join(' or ')}. Add the exact address
                    of each website to the authorized URLs in PostHog.
                </CalloutDescription>
            </CalloutContent>
        </Callout>
    ) : null
}

function ExtensionPanelBody({ panelState }: { panelState: ExtensionPanelState }): JSX.Element {
    const { uiHost, projectName } = useValues(extensionPanelLogic)
    const { requestHostPermission, requestSitePermission, openProjectPath, retry } = useActions(extensionPanelLogic)
    const host = new URL(uiHost).host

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
                            Allow the extension on{' '}
                            {connectSites(uiHost)
                                .map((site) => site.host)
                                .join(' and ')}
                            , so you can connect it to PostHog.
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
        case 'not-connected':
            return <ExtensionConnect />
        case 'unsupported-posthog':
            return (
                <Callout tone="warning">
                    <CalloutContent>
                        <CalloutDescription>
                            The PostHog version on {host} is too old for the extension. Update PostHog, then open this
                            panel again.
                        </CalloutDescription>
                    </CalloutContent>
                </Callout>
            )
        case 'site-permission-needed':
            return (
                <>
                    <Callout tone="info">
                        <CalloutContent>
                            <CalloutDescription>
                                Allow the extension on the authorized URLs of {projectName}, so the tools can run there.
                            </CalloutDescription>
                        </CalloutContent>
                        <CalloutActions>
                            <Button
                                variant="outline"
                                onClick={requestSitePermission}
                                data-attr="toolbar-extension-allow-sites"
                            >
                                Allow access
                            </Button>
                        </CalloutActions>
                    </Callout>
                    <UncoveredUrls />
                    <ExtensionAuthorizedUrlLinks />
                </>
            )
        case 'no-toolbar-access':
            return (
                <Callout tone="warning">
                    <CalloutContent>
                        <CalloutDescription>
                            You don't have access to the extension in this project. Ask a project admin for access, or
                            connect another project.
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
                                {panelState.origin
                                    ? `${panelState.origin} isn't an authorized URL for ${projectName}. If you own and control this website, add it to use the tools here.`
                                    : `The tools run only on the authorized URLs of ${projectName}. Open one of them, or add this website if you own and control it.`}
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
                    <UncoveredUrls />
                    <ExtensionAuthorizedUrlLinks />
                </>
            )
        case 'posthog-app':
            return (
                <>
                    <Callout tone="info">
                        <CalloutContent>
                            <CalloutDescription>
                                This is PostHog, not your website. Open your website to use the tools on it.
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
            return <ExtensionPageToolbarTools />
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
            <div className="mt-auto flex flex-col gap-3">
                {panelState.kind === 'ready' ? <UsageDataQuestion /> : null}
                <ExtensionPanelSettings />
            </div>
        </div>
    )
}
