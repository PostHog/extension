import { getSiteAccess } from './siteAccess'

const POSTHOG = 'https://us.posthog.com'

const contains = vi.hoisted(() => vi.fn<(permissions: { origins: string[] }) => Promise<boolean>>())

vi.mock('./extensionApi', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./extensionApi')>()),
    extensionBrowser: { permissions: { contains } },
}))

test.each([
    ['Chrome needs only PostHog', { sidePanel: {} }, ['https://us.posthog.com/*']],
    ['Safari also needs the page it ends on', {}, ['https://us.posthog.com/*', 'https://posthog.com/*']],
])('for a sign-in, %s', async (_, api, origins) => {
    vi.resetModules()
    vi.doMock('./extensionApi', async (importOriginal) => ({
        ...(await importOriginal<typeof import('./extensionApi')>()),
        extensionBrowser: api,
    }))
    const { connectOrigins } = await import('./siteAccess')

    expect(connectOrigins(POSTHOG)).toEqual(origins)
})

describe('getSiteAccess', () => {
    /** A browser that lets the extension use `granted`, and refuses a pattern with a space. */
    const grant = (...granted: string[]): void => {
        contains.mockImplementation(async ({ origins }) => {
            if (origins.some((origin) => origin.includes(' '))) {
                throw new Error('Invalid match pattern')
            }

            return origins.every((origin) => granted.includes(origin))
        })
    }

    beforeEach(() => grant())

    test.each([
        [
            'a domain and its www alias',
            'https://example.com/pricing',
            ['https://example.com/*', 'https://www.example.com/*'],
        ],
        ['every subdomain', 'https://*.example.com', ['https://*.example.com/*']],
        ['a wildcard inside a label', 'https://app-*.example.com', ['https://*.example.com/*']],
        ['a local site on any port', 'http://localhost:3000', ['http://localhost/*']],
        ['a local site on an IPv6 address', 'http://[::1]:3000/shop', ['http://[::1]/*']],
        ['a port wildcard', 'http://127.0.0.1:*', ['http://127.0.0.1/*']],
    ])('asks for %s', async (_, authorizedUrl, patterns) => {
        await expect(getSiteAccess([authorizedUrl])).resolves.toEqual({
            status: 'missing',
            patterns,
            uncoveredUrls: [],
        })
    })

    test.each([
        ['plain HTTP, where the tools never run', 'http://example.com'],
        ['something that is not a URL', 'example.com'],
    ])('asks for nothing for %s', async (_, authorizedUrl) => {
        await expect(getSiteAccess([authorizedUrl])).resolves.toEqual({
            status: 'granted',
            patterns: [],
            uncoveredUrls: [],
        })
    })

    test.each([
        ['a wildcard before the domain', 'https://*example.com'],
        ['a wildcard instead of the top-level domain', 'https://example.*'],
        ['every subdomain of a single name', 'https://*.localhost:3000'],
        ['every website', 'https://*'],
        ['an address the browser refuses', 'https://exa mple.com'],
    ])('names a URL it can not ask for, and still asks for the others: %s', async (_, uncovered) => {
        await expect(getSiteAccess([uncovered, 'https://app.example.org'])).resolves.toEqual({
            status: 'missing',
            patterns: ['https://app.example.org/*', 'https://www.app.example.org/*'],
            uncoveredUrls: [uncovered],
        })
    })

    test('knows what the person already allowed', async () => {
        grant('https://*.example.com/*')

        await expect(getSiteAccess(['https://*.example.com'])).resolves.toMatchObject({ status: 'granted' })
    })
})
