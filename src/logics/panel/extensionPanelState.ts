import { checkUrlIsAuthorized } from '~/lib/components/AuthorizedUrlList/authorizedUrlMatching'
import type { PanelContextResult } from '~/messaging/backgroundMessages'

export type UnsupportedPageReason = 'browser-page' | 'insecure-page' | 'extension-store'

export type ExtensionPanelState =
    | { kind: 'checking' }
    | { kind: 'unsupported-page'; reason: UnsupportedPageReason }
    | { kind: 'host-permission-needed' }
    | { kind: 'not-connected' }
    /** This PostHog version is too old for the extension. */
    | { kind: 'unsupported-posthog' }
    | { kind: 'no-toolbar-access' }
    | { kind: 'unauthorized-url'; origin: string }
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
}

// Browsers block every extension from scripting their own extension store.
const EXTENSION_STORE_HOSTNAMES = new Set(['chromewebstore.google.com', 'chrome.google.com', 'addons.mozilla.org'])

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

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
            return getPageState(tabUrl, uiHost, context.context.authorizedUrls)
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
