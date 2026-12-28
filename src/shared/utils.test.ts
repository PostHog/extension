import { containsUnstableGeneratedId, elementToQuery, toError, unescapeCssSelector } from './utils'

describe('utils', () => {
    describe('unescapeCssSelector', () => {
        const testCases = [
            {
                input: 'div[data-attr="test"]',
                expected: 'div[data-attr="test"]',
            },
            {
                input: 'div[data-attr="test\\."]',
                expected: 'div[data-attr="test."]',
            },
            {
                input: 'div[data-something="test\\.test\\.test"]',
                expected: 'div[data-something="test.test.test"]',
            },
            {
                input: '.tomato div[data-something="test\\.test\\.test"]',
                expected: '.tomato div[data-something="test.test.test"]',
            },
            {
                input: '\\.tomato div[data-something="test\\.test\\.test"]',
                expected: '.tomato div[data-something="test.test.test"]',
            },
            {
                // escaped characters other than dots must round-trip, not be mangled into dots
                input: '[data-id="base-ui-\\:rg\\:-viewport"] > [data-has-overflow-y=""]',
                expected: '[data-id="base-ui-:rg:-viewport"] > [data-has-overflow-y=""]',
            },
            {
                // CSS.escape emits hex code-point escapes for leading digits, e.g. CSS.escape('123-foo')
                input: '[data-id="\\31 23-foo"]',
                expected: '[data-id="123-foo"]',
            },
            {
                // code point 0 is invalid per the CSS spec - fall back to U+FFFD
                input: '[data-id="\\0 foo"]',
                expected: '[data-id="�foo"]',
            },
            {
                // code point above U+10FFFF is invalid - fall back to U+FFFD
                input: '[data-id="\\ffffff foo"]',
                expected: '[data-id="�foo"]',
            },
        ]
        testCases.forEach(({ input, expected }) => {
            it(`should unescape "${input}" to "${expected}"`, () => {
                const result = unescapeCssSelector(input)
                expect(result).toBe(expected)
            })
        })
    })

    describe('containsUnstableGeneratedId', () => {
        const testCases: Array<{ value: string; expected: boolean }> = [
            { value: 'base-ui-:rg:-viewport', expected: true },
            { value: ':r5:', expected: true },
            { value: 'radix-:R1d6:', expected: true },
            { value: 'base-ui-«r5»-viewport', expected: true },
            { value: 'sidebar-viewport', expected: false },
            { value: 'session.recording.preview', expected: false },
        ]
        it.each(testCases)('$value -> $expected', ({ value, expected }) => {
            expect(containsUnstableGeneratedId(value)).toBe(expected)
        })
    })

    describe('elementToQuery', () => {
        it('does not build selectors from useId-derived data attributes', () => {
            document.body.innerHTML = `
                <div data-id="base-ui-:rg:-viewport">
                    <div data-has-overflow-y=""><button>hi</button></div>
                </div>
            `
            const element = document.querySelector('[data-has-overflow-y]') as HTMLElement
            const selector = elementToQuery(element, [])
            expect(selector).toBeTruthy()
            expect(selector).not.toContain('base-ui-')
        })

        it('uses stable data attributes via finder', () => {
            document.body.innerHTML = `
                <div data-id="sidebar-viewport">
                    <div data-has-overflow-y=""><button>hi</button></div>
                </div>
            `
            const element = document.querySelector('[data-id="sidebar-viewport"]') as HTMLElement
            const selector = elementToQuery(element, [])
            expect(selector).toContain('[data-id="sidebar-viewport"]')
        })
    })

    describe('toError', () => {
        it('returns an existing Error unchanged', () => {
            const original = new TypeError('boom')
            expect(toError(original)).toBe(original)
        })

        it('wraps a raw DOM Event in a real Error that keeps its type', () => {
            // html-to-image rejects with an Event when a page resource fails to load. Without
            // this, posthog-js files an exception with no message and no stack.
            const result = toError(new Event('error'), 'Failed to capture screenshot of html')
            expect(result).toBeInstanceOf(Error)
            expect(result.message).toBe('Failed to capture screenshot of html (threw Event)')
        })

        it.each([
            { input: null, type: 'null' },
            { input: 'oops', type: 'string' },
            { input: 42, type: 'number' },
        ])('names the original type of $input', ({ input, type }) => {
            expect(toError(input).message).toBe(`Non-Error value thrown (${type})`)
        })
    })
})
