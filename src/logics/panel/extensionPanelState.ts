import type { SiteAccess } from '~/browser/siteAccess'
import { checkUrlIsAuthorized } from '~/lib/components/AuthorizedUrlList/authorizedUrlMatching'
import { LOOPBACK_HOSTNAMES } from '~/lib/utils/loopback'
import type { PanelContextResult } from '~/messaging/backgroundMessages'

export type UnsupportedPageReason = 'browser-page' | 'insecure-page' | 'extension-store'

export type ExtensionPanelState =
    | { kind: 'checking' }
    | { kind: 'unsupported-page'; reason: UnsupportedPageReason }
    | { kind: 'host-permission-needed' }
    | { kind: 'not-connected' }
    /** This PostHog version is too old for the extension. */
    | { kind: 'unsupported-posthog' }
    | { kind: 'site-permission-needed' }
    | { kind: 'no-toolbar-access' }
    /** The origin is null when the browser hides it, because the extension has no access to that site. */
    | { kind: 'unauthorized-url'; origin: string | null }
    /** The PostHog app itself, when the project doesn't list it as an authorized URL. */
    | { kind: 'posthog-app' }
    | { kind: 'error' }
    | { kind: 'ready'; origin: string }

export interface ExtensionPanelInputs {
    /** `undefined` while the active tab is still being read. */
    tabUrl: string | null | undefined
    uiHost: string
    /** `null` while the permission check is pending. */
    hostPermission: boolean | null
    /** What PostHog says about the current project, `null` while it loads. */
    context: PanelContextResult | null
    /** `null` while the permission check is pending. */
    siteAccess: SiteAccess | null
}

// Browsers block every extension from scripting their own extension store.
const EXTENSION_STORE_HOSTNAMES = new Set(['chromewebstore.google.com', 'chrome.google.com', 'addons.mozilla.org'])

/** PostHog authorizes http(s) sites only, and plain http only on loopback hosts. */
function unsupportedPageReason(tabUrl: string | null): UnsupportedPageReason | null {
    if (!tabUrl) {
        return 'browser-page'
    }

    let parsed: URL
    try {
        parsed = new URL(tabUrl)
    } catch {
        return 'browser-page'
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return 'browser-page'
    }

    if (parsed.protocol === 'http:' && !LOOPBACK_HOSTNAMES.has(parsed.hostname)) {
        return 'insecure-page'
    }

    if (EXTENSION_STORE_HOSTNAMES.has(parsed.hostname)) {
        return 'extension-store'
    }

    return null
}

/** The person connects first, on any page. Which project is connected decides on which pages the tools run. */
export function getExtensionPanelState({
    tabUrl,
    uiHost,
    hostPermission,
    context,
    siteAccess,
}: ExtensionPanelInputs): ExtensionPanelState {
    if (tabUrl === undefined || hostPermission === null) {
        return { kind: 'checking' }
    }

    if (!hostPermission) {
        return { kind: 'host-permission-needed' }
    }

    switch (context?.status) {
        case undefined:
            return { kind: 'checking' }
        case 'not-connected':
            return { kind: 'not-connected' }
        case 'unsupported':
            return { kind: 'unsupported-posthog' }
        case 'denied':
            return { kind: 'no-toolbar-access' }
        case 'error':
            return { kind: 'error' }
        case 'connected':
            return tabUrl || siteAccess?.status === 'every-site'
                ? getPageState(tabUrl, uiHost, context.context.authorizedUrls)
                : getHiddenPageState(siteAccess?.status)
    }
}

function getHiddenPageState(status: 'granted' | 'missing' | undefined): ExtensionPanelState {
    switch (status) {
        case undefined:
            return { kind: 'checking' }
        case 'missing':
            return { kind: 'site-permission-needed' }
        case 'granted':
            return { kind: 'unauthorized-url', origin: null }
    }
}

function getPageState(tabUrl: string | null, uiHost: string, authorizedUrls: string[]): ExtensionPanelState {
    const reason = unsupportedPageReason(tabUrl)
    if (reason || !tabUrl) {
        return { kind: 'unsupported-page', reason: reason ?? 'browser-page' }
    }

    const { origin } = new URL(tabUrl)
    if (!checkUrlIsAuthorized(tabUrl, authorizedUrls)) {
        // Only a website the user owns belongs in the list, so the PostHog app never asks to be added to it.
        return origin === uiHost ? { kind: 'posthog-app' } : { kind: 'unauthorized-url', origin }
    }

    return { kind: 'ready', origin }
}

/** The authorized URLs a link can open. A wildcard entry names many sites, so it has no single page to open. */
export function openableAuthorizedUrls(authorizedUrls: string[]): string[] {
    const urls = authorizedUrls.filter((url) => !url.includes('*') && isAbsoluteUrl(url))
    return [...new Set(urls)]
}

function isAbsoluteUrl(url: string): boolean {
    try {
        new URL(url)
        return true
    } catch {
        return false
    }
}
