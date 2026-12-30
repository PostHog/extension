import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Spinner } from '@posthog/quill'

import { connectSites } from '~/browser/siteAccess'
import { Logo } from '~/lib/brand'
import { urls } from '~/lib/urls'

import { AuthorizedUrlLinks } from './AuthorizedUrlLinks'
import { Connect } from './Connect'
import { PageTools } from './PageTools'
import { panelLogic } from './panelLogic'
import { PanelSettings } from './PanelSettings'
import type { PanelState, UnsupportedPageReason } from './panelState'
import { UsageDataQuestion } from './UsageDataQuestion'

const UNSUPPORTED_PAGE_MESSAGES: Record<UnsupportedPageReason, string> = {
    'browser-page': "The extension can't run on this page. Open your website to use it.",
    'insecure-page': 'The extension needs a secure page. Open the https version of this site.',
    'extension-store': "Browsers don't let extensions run on this page. Open your website to use the tools.",
}

function UncoveredUrls(): JSX.Element | null {
    const { siteAccess } = useValues(panelLogic)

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

function PanelBody({ panelState }: { panelState: PanelState }): JSX.Element {
    const { uiHost, projectName } = useValues(panelLogic)
    const { requestHostPermission, requestSitePermission, openProjectPath, retry } = useActions(panelLogic)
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
                    <AuthorizedUrlLinks />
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
                        <Button variant="outline" onClick={requestHostPermission} data-attr="allow-host">
                            Allow access
                        </Button>
                    </CalloutActions>
                </Callout>
            )
        case 'not-connected':
            return <Connect />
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
                            <Button variant="outline" onClick={requestSitePermission} data-attr="allow-sites">
                                Allow access
                            </Button>
                        </CalloutActions>
                    </Callout>
                    <UncoveredUrls />
                    <AuthorizedUrlLinks />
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
                                // Toolbar naming exception: PostHog's settings call the section that.
                                onClick={() => openProjectPath(urls.settings('project-toolbar', 'authorized-urls'))}
                                data-attr="authorized-urls"
                            >
                                Open authorized URLs
                            </Button>
                        </CalloutActions>
                    </Callout>
                    <UncoveredUrls />
                    <AuthorizedUrlLinks />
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
                    <AuthorizedUrlLinks />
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
                        <Button variant="outline" onClick={retry} data-attr="retry">
                            Try again
                        </Button>
                    </CalloutActions>
                </Callout>
            )
        case 'ready':
            return <PageTools />
    }
}

export function Panel(): JSX.Element {
    const { panelState } = useValues(panelLogic)

    return (
        <div data-quill className="flex min-h-screen flex-col gap-3 p-3">
            <h1 className="m-0 flex">
                <Logo size="xs" title="PostHog" />
            </h1>
            <PanelBody panelState={panelState} />
            <div className="mt-auto flex flex-col gap-3">
                {panelState.kind === 'ready' ? <UsageDataQuestion /> : null}
                <PanelSettings />
            </div>
        </div>
    )
}
