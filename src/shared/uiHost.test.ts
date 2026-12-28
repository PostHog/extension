import { canonicalizeUiHost, joinWithUiHost } from './uiHost'

describe('joinWithUiHost', () => {
    test.each([
        ['https://us.posthog.com', '/settings/project', 'https://us.posthog.com/settings/project'],
        ['https://us.posthog.com', 'settings/project', 'https://us.posthog.com/settings/project'],
        ['https://us.posthog.com///', '/settings/project', 'https://us.posthog.com/settings/project'],
        ['https://us.posthog.com', '//example.com/x', 'https://us.posthog.com/example.com/x'],
        ['https://us.posthog.com', '?a=1', 'https://us.posthog.com/?a=1'],
        ['https://us.posthog.com', '#hash', 'https://us.posthog.com/#hash'],
    ])('joins %s and %s', (uiHost, path, expected) => {
        expect(joinWithUiHost(uiHost, path)).toBe(expected)
    })
})

describe('canonicalizeUiHost', () => {
    test.each([
        ['https://us.posthog.com', 'https://us.posthog.com'],
        ['https://us.posthog.com/project/1?a=1#b', 'https://us.posthog.com'],
        ['http://localhost:8010/', 'http://localhost:8010'],
        ['https://us.posthog.com@example.com', null],
        ['javascript:alert(1)', null],
        ['not a url', null],
        ['', null],
        [undefined, null],
    ])('%s -> %s', (candidate, expected) => {
        expect(canonicalizeUiHost(candidate)).toBe(expected)
    })
})
