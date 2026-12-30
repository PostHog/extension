import { LOOPBACK_HOSTNAMES } from '~/lib/utils/loopback'

import { extensionBrowser, isSafari } from './extensionApi'

const EVERY_SITE = ['http://*/*', 'https://*/*']

/**
 * Chrome and Firefox give access to every site at install. Safari starts without any, and people can take it back in every
 * browser, so then the panel asks for the project's websites. The browser hides the URL of every other tab.
 */
export interface SiteAccess {
    status: 'every-site' | 'granted' | 'missing'
    /** What the panel can ask for. */
    patterns: string[]
    /** Authorized URLs that no pattern covers without covering other people's websites too. */
    uncoveredUrls: string[]
}

/** The sites a sign-in needs: PostHog, and in Safari also the page it redirects to, whose URL the extension reads. */
export function connectSites(uiHost: string): URL[] {
    // Safari has no redirect URL for extensions, so there a page on posthog.com takes its place.
    const sites = isSafari(extensionBrowser) ? [uiHost, __POSTHOG_EXTENSION_SAFARI_REDIRECT_URI__] : [uiHost]
    return sites.map((site) => new URL(site))
}

export function connectOrigins(uiHost: string): string[] {
    return [...new Set(connectSites(uiHost).map(originPattern))]
}

/** Match patterns can't name a port, so they cover every port of the host. */
function originPattern({ protocol, hostname }: URL): string {
    return `${protocol}//${hostname}/*`
}

// Everything up to the port, path, query or fragment. An IPv6 address has its colons in brackets.
const PROTOCOL_AND_HOST = /^(https?:)\/\/(\[[^\]]*\]|[^/:?#]+)/

/** The match patterns that cover an authorized URL, or null when a pattern can't cover it without other websites. */
function patternsForAuthorizedUrl(authorizedUrl: string): string[] | null {
    const [, protocol, host] = authorizedUrl.match(PROTOCOL_AND_HOST) ?? []
    if (!host || (protocol === 'http:' && !LOOPBACK_HOSTNAMES.has(host))) {
        // The tools don't run on plain HTTP either.
        return []
    }

    if (!host.includes('*')) {
        const isDomain = /[a-z]/i.test(host) && host.includes('.')
        const alias = host.startsWith('www.') ? host.slice('www.'.length) : `www.${host}`
        // PostHog treats a domain and its `www` alias as the same site.
        return [host, ...(isDomain ? [alias] : [])].map((name) => `${protocol}//${name}/*`)
    }

    // A match pattern takes a wildcard only as the whole first label, so `app-*.example.com` needs `*.example.com`.
    const parent = host.slice(host.lastIndexOf('*') + 1).replace(/^[^.]*\./, '')
    return parent.includes('.') ? [`${protocol}//*.${parent}/*`] : null
}

/** Null when the browser refuses the pattern. */
async function containsOrigins(origins: string[]): Promise<boolean | null> {
    try {
        return await extensionBrowser.permissions.contains({ origins })
    } catch {
        return null
    }
}

export async function getSiteAccess(authorizedUrls: string[]): Promise<SiteAccess> {
    if (await containsOrigins(EVERY_SITE)) {
        return { status: 'every-site', patterns: [], uncoveredUrls: [] }
    }

    // One by one, because a pattern that the browser refuses would fail the others with it.
    const urls = await Promise.all(
        authorizedUrls.map(async (url) => {
            const patterns = patternsForAuthorizedUrl(url)
            const access = await Promise.all((patterns ?? []).map((pattern) => containsOrigins([pattern])))
            return { url, patterns, isCovered: patterns !== null && !access.includes(null), access }
        })
    )
    const covered = urls.filter(({ isCovered }) => isCovered)
    return {
        status: covered.some(({ access }) => access.includes(false)) ? 'missing' : 'granted',
        patterns: [...new Set(covered.flatMap(({ patterns }) => patterns ?? []))],
        uncoveredUrls: urls.filter(({ isCovered }) => !isCovered).map(({ url }) => url),
    }
}

/** Call it without an `await` before it, because the prompt needs the click's user gesture. */
export async function requestSitePermission(patterns: string[]): Promise<void> {
    await extensionBrowser.permissions.request({ origins: patterns })
}
