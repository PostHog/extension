import { endsWithTrailingSlash, isTooSpecificWildcardHref, withoutPostHogInit } from '~/shared/stats/currentPageLogic'

const posthogInitHashParam =
    '__posthog={%22action%22:%20%22ph_authorize%22,%20%22token%22:%20%the-ph-token%22,%20%22temporaryToken%22:%20%the-posthog-token%22,%20%22actionId%22:%20null,%20%22userIntent%22:%20%22heatmaps%22,%20%22toolbarVersion%22:%20%22toolbar%22,%20%22apiURL%22:%20%22https://eu.posthog.com%22,%20%22dataAttributes%22:%20[%22data-attr%22],%20%22instrument%22:%20true,%20%22userEmail%22:%20%user-email@gmail.com%22,%20%22distinctId%22:%20%the-distinct-id%22}'

describe('current page logic', () => {
    describe('cleaning href', () => {
        it('can ignore posthog init hash param when other hash params present', () => {
            // not technically a valid URL but :shrug:
            expect(withoutPostHogInit(`https://wat.io?something=a#${posthogInitHashParam}#myfragment`)).toBe(
                'https://wat.io?something=a#myfragment'
            )
        })
        it('can handle multiple curly braces in the init', () => {
            // not technically a valid URL but :shrug:
            expect(
                withoutPostHogInit(
                    `https://wat.io?something=a#__posthog={something}and something}#myfragment={something}`
                )
            ).toBe('https://wat.io?something=a#myfragment={something}')
        })
        it('can ignore posthog init hash param when no other hash params present', () => {
            expect(withoutPostHogInit(`https://wat.io?something=a#${posthogInitHashParam}`)).toBe(
                'https://wat.io?something=a'
            )
        })
        it.each([
            [
                'https://wat.io/page#__posthog_toolbar=code:abc,client_id:xyz,iss:https%3A%2F%2Fus.posthog.com',
                'https://wat.io/page',
            ],
            ['https://wat.io/page#section1&__posthog_toolbar=code:abc,client_id:xyz', 'https://wat.io/page#section1'],
            ['https://wat.io/app#/products?__posthog_toolbar=code:abc,client_id:xyz', 'https://wat.io/app#/products'],
            ['https://wat.io/app#/products?__posthog_toolbar=code:abc&tab=2', 'https://wat.io/app#/products?tab=2'],
            ['https://wat.io/app#/my__posthog_toolbar=route', 'https://wat.io/app#/my__posthog_toolbar=route'],
            [
                'https://wat.io/page?__posthog_toolbar=variantA#details',
                'https://wat.io/page?__posthog_toolbar=variantA#details',
            ],
        ])('drops the toolbar OAuth callback param from %s', (href, expected) => {
            expect(withoutPostHogInit(href)).toBe(expected)
        })
        it('gives nonsense back if it receives it', () => {
            expect(withoutPostHogInit('i am not a url')).toBe('i am not a url')
        })
        it('supports wildcards too', () => {
            expect(withoutPostHogInit('https://*.wat.io/category/*/product/1/?something=a#myfragment')).toBe(
                'https://*.wat.io/category/*/product/1/?something=a#myfragment'
            )
        })
    })

    describe('spotting a pattern that matches too little', () => {
        it.each([
            ['https://*.wat.io/project/*/', true],
            ['https://wat.io/pricing', true],
            ['https://*.wat.io/project/*', false],
            ['https://wat.io/*', false],
            ['https://wat.io/* ', true],
            ['', false],
            ['   ', false],
        ])('%s is too specific: %s', (wildcardHref, expected) => {
            expect(isTooSpecificWildcardHref(wildcardHref)).toBe(expected)
        })

        it.each([
            ['https://*.wat.io/project/*/', true],
            ['https://wat.io/', true],
            ['https://*.wat.io/project/*', false],
            ['https://wat.io/pricing', false],
        ])('%s ends with a trailing slash: %s', (wildcardHref, expected) => {
            expect(endsWithTrailingSlash(wildcardHref)).toBe(expected)
        })
    })
})
