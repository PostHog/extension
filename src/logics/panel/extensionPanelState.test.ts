import type { SiteAccess } from '~/browser/siteAccess'

import { ExtensionPanelInputs, getExtensionPanelState, openableAuthorizedUrls } from './extensionPanelState'

const siteAccess = (status: SiteAccess['status']): SiteAccess => ({ status, patterns: [], uncoveredUrls: [] })

const connected = (...authorizedUrls: string[]): ExtensionPanelInputs['context'] => ({
    status: 'connected',
    context: {
        distinctId: null,
        project: { teamId: 2, projectId: 1, name: 'Example site' },
        authorizedUrls,
        dataAttributes: [],
        entitlements: {},
    },
})

const READY_INPUTS: ExtensionPanelInputs = {
    tabUrl: 'https://www.example.com/pricing',
    uiHost: 'https://us.posthog.com',
    hostPermission: true,
    context: connected('https://example.com'),
    siteAccess: siteAccess('every-site'),
}

describe('extensionPanelState', () => {
    describe('getExtensionPanelState', () => {
        test.each<[string, Partial<ExtensionPanelInputs>, ReturnType<typeof getExtensionPanelState>]>([
            ['authorized page', {}, { kind: 'ready', origin: 'https://www.example.com' }],
            ['tab not read yet', { tabUrl: undefined }, { kind: 'checking' }],
            ['browser page', { tabUrl: 'chrome://extensions' }, { kind: 'unsupported-page', reason: 'browser-page' }],
            ['no tab url', { tabUrl: null }, { kind: 'unsupported-page', reason: 'browser-page' }],
            [
                'plain http on a public host',
                { tabUrl: 'http://example.com' },
                { kind: 'unsupported-page', reason: 'insecure-page' },
            ],
            [
                'plain http on loopback',
                { tabUrl: 'http://localhost:3000/', context: connected('http://localhost:3000') },
                { kind: 'ready', origin: 'http://localhost:3000' },
            ],
            [
                'Chrome extension store',
                { tabUrl: 'https://chromewebstore.google.com/category/extensions' },
                { kind: 'unsupported-page', reason: 'extension-store' },
            ],
            [
                'Firefox extension store',
                { tabUrl: 'https://addons.mozilla.org/en-US/firefox/' },
                { kind: 'unsupported-page', reason: 'extension-store' },
            ],
            ['the PostHog app', { tabUrl: 'https://us.posthog.com/project/1' }, { kind: 'posthog-app' }],
            [
                'the PostHog app as an authorized URL',
                { tabUrl: 'https://us.posthog.com/project/1', context: connected('https://us.posthog.com') },
                { kind: 'ready', origin: 'https://us.posthog.com' },
            ],
            ['host permission pending', { hostPermission: null }, { kind: 'checking' }],
            [
                'host permission missing, on any page',
                { hostPermission: false, tabUrl: null },
                { kind: 'host-permission-needed' },
            ],
            ['context loading', { context: null }, { kind: 'checking' }],
            [
                'no connected project, on any page',
                { context: { status: 'not-connected' }, tabUrl: 'about:blank' },
                { kind: 'not-connected' },
            ],
            ['an older PostHog', { context: { status: 'unsupported' } }, { kind: 'unsupported-posthog' }],
            ['a refused project', { context: { status: 'denied' } }, { kind: 'no-toolbar-access' }],
            ['a failed request', { context: { status: 'error' } }, { kind: 'error' }],
            ['a hidden page before the check', { tabUrl: null, siteAccess: null }, { kind: 'checking' }],
            [
                'a hidden page without access to the websites',
                { tabUrl: null, siteAccess: siteAccess('missing') },
                { kind: 'site-permission-needed' },
            ],
            [
                'a hidden page next to allowed websites',
                { tabUrl: null, siteAccess: siteAccess('granted') },
                { kind: 'unauthorized-url', origin: null },
            ],
            [
                'page not in authorized URLs',
                { context: connected('https://example.co') },
                { kind: 'unauthorized-url', origin: 'https://www.example.com' },
            ],
        ])('%s', (_, overrides, expected) => {
            expect(getExtensionPanelState({ ...READY_INPUTS, ...overrides })).toEqual(expected)
        })
    })

    test('openableAuthorizedUrls skips wildcards, repeats and invalid entries', () => {
        expect(
            openableAuthorizedUrls(['https://example.com', 'https://*.example.com', 'https://example.com', 'not a url'])
        ).toEqual(['https://example.com'])
    })
})
