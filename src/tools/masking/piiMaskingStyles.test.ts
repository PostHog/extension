import { PostHog } from 'posthog-js'

import { OVERLAY_ROOT_ATTRIBUTE } from '~/tools/elements/elementUtils'

import { applyPiiMaskingStylesheet, generatePiiMaskingCSS } from './piiMaskingStyles'

// How jsdom reports `transparent`.
const TRANSPARENT = 'rgba(0, 0, 0, 0)'

describe('generatePiiMaskingCSS', () => {
    it('previews elements matched by the session recording block selector', () => {
        const posthog = { config: { session_recording: { blockSelector: '.ph-replay-block' } } } as unknown as PostHog

        const css = generatePiiMaskingCSS('#888888', posthog)

        expect(css).toMatch(/:is\(\.ph-replay-block, [^)]*\)\S*::before/)
    })

    it('masks every input when a selector list is extended with pseudo-elements', () => {
        const posthog = { config: { session_recording: { maskAllInputs: true } } } as unknown as PostHog

        const css = generatePiiMaskingCSS('#888888', posthog)

        expect(css).toMatch(/:is\(input, textarea, select, [^)]*\)\S*::before/)
        expect(css).not.toContain('input, textarea, select::before')
    })

    it.each([
        { control: 'textarea', className: '', config: { maskAllInputs: true } },
        { control: 'input', className: '', config: { maskAllInputs: true } },
        { control: 'select', className: '', config: { maskAllInputs: true } },
        { control: 'textarea', className: '', config: { maskInputOptions: { textarea: true } } },
        { control: 'input', className: '', config: { maskInputOptions: { text: true } } },
        { control: 'textarea', className: 'ph-no-capture', config: {} },
        {
            control: 'input',
            className: '',
            attributes: { type: 'phone' },
            config: { maskInputOptions: { text: true } },
        },
        { control: 'input', className: '', attributes: { 'data-rr-is-password': 'true' }, config: {} },
        { control: 'textarea', className: 'private-note', config: { maskTextSelector: '.private-note ' } },
    ])(
        'hides the value of a $control matched by $config with class "$className"',
        ({ control, className, attributes, config }) => {
            const element = document.createElement(control)
            element.className = className
            Object.entries(attributes ?? {}).forEach(([name, value]) => element.setAttribute(name, value))
            document.body.appendChild(element)

            applyPiiMaskingStylesheet('masking', true, '#888888', {
                config: { session_recording: config },
            } as unknown as PostHog)

            expect(getComputedStyle(element).color).toEqual(TRANSPARENT)
            element.remove()
            applyPiiMaskingStylesheet('masking', false, '#888888', null)
        }
    )

    it('hides a canvas inside a masked container, so a screenshot of the canvas alone is blank', () => {
        const container = document.createElement('div')
        container.className = 'ph-no-capture'
        const canvas = container.appendChild(document.createElement('canvas'))
        document.body.appendChild(container)

        applyPiiMaskingStylesheet('masking', true, '#888888', null)

        expect(getComputedStyle(canvas).opacity).toEqual('0')
        container.remove()
        applyPiiMaskingStylesheet('masking', false, '#888888', null)
    })

    it.each([
        { source: 'the project setting', page: {}, project: { maskAllInputs: true }, color: TRANSPARENT },
        {
            source: 'the page over the project setting',
            page: { maskAllInputs: false },
            project: { maskAllInputs: true },
            color: 'initial',
        },
        { source: 'a mask of all text', page: {}, project: { maskTextSelector: '*' }, color: TRANSPARENT },
        {
            source: 'the project setting of an older posthog-js',
            page: {},
            project: { maskAllInputs: true },
            key: '$session_recording_masking',
            color: TRANSPARENT,
        },
    ])('takes the masking of a textarea from $source', ({ page, project, key, color }) => {
        const element = document.body.appendChild(document.createElement('textarea'))

        applyPiiMaskingStylesheet('masking', true, '#888888', {
            config: { session_recording: page },
            get_property: (name: string) =>
                name === (key ?? '$session_recording_remote_config')
                    ? key
                        ? project
                        : { masking: project }
                    : undefined,
        } as unknown as PostHog)

        expect(getComputedStyle(element).color).toEqual(color)
        element.remove()
        applyPiiMaskingStylesheet('masking', false, '#888888', null)
    })

    it.each(['x){} input { color: red } y:is(z', ':is(.open', '[data-open="'])(
        'drops the selector %s, which would change the rules around it',
        (blockSelector) => {
            const cssFor = (config: object): string =>
                generatePiiMaskingCSS('#888888', { config: { session_recording: config } } as unknown as PostHog)

            expect(cssFor({ blockSelector })).toEqual(cssFor({}))
        }
    )

    it.each([
        {
            place: 'a nested shadow root',
            nestedRoot: (host: HTMLElement): ShadowRoot =>
                host
                    .attachShadow({ mode: 'open' })
                    .appendChild(document.createElement('div'))
                    .attachShadow({ mode: 'open' }),
        },
        {
            place: 'a same-origin iframe',
            nestedRoot: (host: HTMLElement): Document =>
                host.appendChild(document.createElement('iframe')).contentDocument as Document,
        },
    ])('adds the masks to $place, and removes them again', ({ nestedRoot }) => {
        const host = document.body.appendChild(document.createElement('div'))
        const root = nestedRoot(host)

        applyPiiMaskingStylesheet('masking', true, '#888888', null)
        const masks = root.getElementById('masking')?.textContent
        applyPiiMaskingStylesheet('masking', false, '#888888', null)

        expect(masks).toEqual(generatePiiMaskingCSS('#888888', null))
        expect(root.getElementById('masking')).toBeNull()
        host.remove()
    })

    it("leaves the overlay's own shadow root alone", () => {
        const overlay = document.body.appendChild(document.createElement('div'))
        overlay.setAttribute(OVERLAY_ROOT_ATTRIBUTE, '')
        const root = overlay.attachShadow({ mode: 'open' })

        applyPiiMaskingStylesheet('masking', true, '#888888', null)

        expect(root.getElementById('masking')).toBeNull()
        overlay.remove()
        applyPiiMaskingStylesheet('masking', false, '#888888', null)
    })
})
