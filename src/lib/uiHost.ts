// The service worker imports this module, so it must not import anything that reads `window`.

/**
 * Returns the origin of a PostHog host, or null for anything that is not a plain http(s) URL. A URL with a user name
 * is rejected, because `https://us.posthog.com@example.com` reads like another host than the one it opens.
 */
export function canonicalizeUiHost(candidate: string | undefined | null): string | null {
    if (!candidate) {
        return null
    }

    try {
        const { protocol, username, password, origin } = new URL(candidate)
        const isWebUrl = protocol === 'http:' || protocol === 'https:'
        return isWebUrl && !username && !password ? origin : null
    } catch {
        return null
    }
}

/** A path that starts with `//` stays on the host, so it cannot name another one. */
export function joinWithUiHost(uiHost: string, path: string): string {
    return `${uiHost.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}
