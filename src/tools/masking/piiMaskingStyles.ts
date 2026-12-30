import { PostHog } from 'posthog-js'

import { OVERLAY_ROOT_ATTRIBUTE } from '~/tools/elements/elementUtils'

import { replayMaskingConfig } from './replayMaskingConfig'

const SHIMMER_EFFECT_CSS = `
    @keyframes shimmer {
        0% {
            background-position: -200% 0;
        }
        100% {
            background-position: 200% 0;
        }
    }
`

interface Color {
    r: number
    g: number
    b: number
}

const lighten = (color: Color, amount: number): Color => {
    const newR = Math.min(255, color.r + amount)
    const newG = Math.min(255, color.g + amount)
    const newB = Math.min(255, color.b + amount)
    return { r: newR, g: newG, b: newB }
}

const darken = (color: Color, amount: number): Color => {
    const newR = Math.max(0, color.r - amount)
    const newG = Math.max(0, color.g - amount)
    const newB = Math.max(0, color.b - amount)
    return { r: newR, g: newG, b: newB }
}

const parseColorFromHex = (hex: string): Color => {
    const r = parseInt(hex.substring(0, 2), 16)
    const g = parseInt(hex.substring(2, 4), 16)
    const b = parseInt(hex.substring(4, 6), 16)
    return { r, g, b }
}

const colorToHex = (color: Color): string => {
    return `#${color.r.toString(16).padStart(2, '0')}${color.g.toString(16).padStart(2, '0')}${color.b.toString(16).padStart(2, '0')}`
}

const getColorPalette = (color: string): [Color, Color, Color, Color, Color] => {
    const hex = color.replace('#', '')
    const baseColor = parseColorFromHex(hex)

    const color1 = darken(baseColor, 30)
    const color2 = darken(baseColor, 15)
    const color3 = baseColor
    const color4 = lighten(baseColor, 15)
    const color5 = darken(baseColor, 15)

    return [color1, color2, color3, color4, color5]
}

const SPECIFICITY_BOOST = '#ph-pii-mask#ph-pii-mask#ph-pii-mask'
const BOOSTED = `:not(${SPECIFICITY_BOOST})`
const NOT_OVERLAY = `:not([${OVERLAY_ROOT_ATTRIBUTE}])`
// A shadow root has no body, so this names what to leave out instead.
const ANY_CONTENT = `:not(html, head, head *)${BOOSTED}${NOT_OVERLAY}`

const MEDIA = ':is(img, svg, video, canvas, iframe, object, embed)'

const HIDDEN_MEDIA_CSS = `
            opacity: 0 !important;
            clip-path: inset(100%) !important;
        `

const HIDDEN_TEXT_CSS = `
            color: transparent !important;
            -webkit-text-fill-color: transparent !important;
            -webkit-text-stroke: 0 !important;
            -webkit-text-security: disc !important;
            text-shadow: none !important;
`

// SVG text is painted with `fill`, not with `color`.
const SVG_TEXT = ':is(text, tspan, textPath)'
const HIDDEN_SVG_TEXT_CSS = `
            fill: transparent !important;
            stroke: transparent !important;
        `

// The overlay inherits from the page's body, so its root resets the inherited properties.
const OVERLAY_RESET_CSS = `
        [${OVERLAY_ROOT_ATTRIBUTE}] {
            color: initial;
            -webkit-text-fill-color: currentcolor;
            -webkit-text-stroke: 0;
            -webkit-text-security: none;
        }
`

// The "total privacy" project setting masks the text of every element. An overlay on each one would need
// `position: relative` everywhere, which breaks the page's layout, so this only hides the text.
// These styles can't reach the text that an embed or a canvas draws, so it hides those as a whole.
const ALL_TEXT_MASKING_CSS = `
        ${ANY_CONTENT} {${HIDDEN_TEXT_CSS}}
        ${SVG_TEXT}${BOOSTED} {${HIDDEN_SVG_TEXT_CSS}}
        :is(iframe, object, embed, canvas)${BOOSTED} {${HIDDEN_MEDIA_CSS}}
`

const ALL_BLOCKED_CSS = `
        ${ALL_TEXT_MASKING_CSS}
        ${MEDIA}${BOOSTED} {${HIDDEN_MEDIA_CSS}}
        ${ANY_CONTENT} {
            background-image: none !important;
        }
`

const isValidSelector = (selector: string): boolean => {
    try {
        document.createDocumentFragment().querySelector(selector)
        return true
    } catch {
        return false
    }
}

// Selectors can come from the project settings, so one must not close the rule around it and add its own CSS.
// The parser closes an open bracket, string or comment at the end of the input. Such a selector stays valid
// with one more closing bracket, and a complete selector does not.
const isSafeSelector = (selector: string): boolean =>
    isValidSelector(selector) && !isValidSelector(`${selector})`) && !isValidSelector(`${selector}]`)

const generatePiiMaskingCSSForSelector = (
    selector: string,
    colors: [string, string, string, string, string]
): string => {
    // The group keeps suffixes like `::before` off the last selector of a list only, and off trailing whitespace.
    // The IDs match nothing. They raise the specificity above the page's own `!important` rules.
    selector = `:is(${selector.trim()}, ${SPECIFICITY_BOOST})${NOT_OVERLAY}`
    const shimmerBackground = `linear-gradient(
                90deg,
                ${colors[0]} 0%,
                ${colors[1]} 20%,
                ${colors[2]} 40%,
                ${colors[3]} 60%,
                ${colors[4]} 80%,
                ${colors[0]} 100%
            )`
    // Form controls and embedded media render no `::before`, so the overlay can't cover one that matches directly.
    // `-webkit-text-fill-color` wins over `color` when a page sets both, so both must be transparent.
    // An inline `!important` fill still wins, so `-webkit-text-security` also replaces the characters with dots.
    // For the same reason, media gets a `clip-path` next to its `opacity`.
    // A screenshot can hold one element without its container's overlay, so descendants must hide their own content.
    return `
        ${selector} {
            position: relative !important;
        }
        ${selector}::before {
            content: '';
            position: absolute;
            inset: 0;
            background: ${shimmerBackground};
            background-size: 200% 100%;
            animation: shimmer 6s ease-in-out infinite;
            z-index: 999999;
            pointer-events: none;
        }
        ${selector}:is(input, textarea, select) {
            background: ${shimmerBackground} 0 0 / 200% 100% !important;
            animation: shimmer 6s ease-in-out infinite !important;
        }
        ${selector}${MEDIA},
        ${selector} ${MEDIA} {${HIDDEN_MEDIA_CSS}}
        ${selector},
        ${selector} ${NOT_OVERLAY} {${HIDDEN_TEXT_CSS}}
        ${selector}${SVG_TEXT},
        ${selector} ${SVG_TEXT} {${HIDDEN_SVG_TEXT_CSS}}
        ${selector} ${NOT_OVERLAY} {
            background-image: none !important;
        }
    `
}

// Every other `type`, unknown ones included, is a text input.
const NON_TEXT_INPUT_TYPES =
    'button checkbox color date datetime-local email file hidden image month number password radio range reset search submit tel time url week'.split(
        ' '
    )

// Session replay masks a control when `maskInputOptions` enables its tag name or its input type.
const selectorForMaskInputOption = (option: string): string => {
    switch (option) {
        case 'textarea':
        case 'select':
            return option
        case 'text':
            return `input:not(${NON_TEXT_INPUT_TYPES.map((type) => `[type="${type}" i]`).join(', ')})`
        case 'password':
            // The recorder sets the attribute on a password field that the page reveals as text.
            return 'input[type="password" i], input[data-rr-is-password]'
        default:
            return `input[type="${CSS.escape(option)}" i]`
    }
}

export const generatePiiMaskingCSS = (baseColor: string, posthog: PostHog | null): string => {
    const [color1, color2, color3, color4, color5] = getColorPalette(baseColor).map(colorToHex)

    // There's some checks that can be a regexp or even done via JS which means we can't do it CSS based
    // We're ok with that for now, but we should consider reworking this in the future
    // to make use of ResizeObserver to detect changes in the DOM and update the CSS accordingly
    const selectors = new Set<string>(['.ph-no-capture', '.ph-sensitive'])
    let blocksEverything = false
    if (posthog) {
        const config = replayMaskingConfig(posthog)
        selectors.add(typeof config.blockClass === 'string' ? `.${config.blockClass}` : '.ph-no-capture')
        selectors.add(typeof config.maskTextClass === 'string' ? `.${config.maskTextClass}` : '.ph-mask')
        if (typeof config.blockSelector === 'string') {
            blocksEverything = config.blockSelector.trim() === '*'
            selectors.add(config.blockSelector)
        }

        if (typeof config.maskTextSelector === 'string') {
            selectors.add(config.maskTextSelector)
        }

        if (config.maskAllInputs === true) {
            selectors.add('input, textarea, select')
        } else {
            Object.entries({ password: true, ...config.maskInputOptions })
                .filter(([, masked]) => masked)
                .forEach(([option]) => selectors.add(selectorForMaskInputOption(option)))
        }
    }

    const cssForSelector = (selector: string): string => {
        if (selector.trim() === '*') {
            return blocksEverything ? ALL_BLOCKED_CSS : ALL_TEXT_MASKING_CSS
        }

        return generatePiiMaskingCSSForSelector(selector, [color1, color2, color3, color4, color5])
    }

    const selectorsCss = Array.from(selectors).filter(isSafeSelector).map(cssForSelector).join('\n')

    return `
        ${SHIMMER_EFFECT_CSS}
        ${selectorsCss}
        ${OVERLAY_RESET_CSS}
    `
}

export const PII_MASKING_PRESET_COLORS = [
    { label: 'Grey', value: '#888888' },
    { label: 'Red', value: '#aa7777' },
    { label: 'Blue', value: '#7788aa' },
    { label: 'Green', value: '#88aa88' },
    { label: 'Purple', value: '#9988aa' },
    { label: 'Orange', value: '#aa9988' },
] as const

export const getPiiMaskingWarnings = (posthog: PostHog): string[] => {
    const warnings: string[] = []
    if (posthog.sessionRecording?.status === 'active') {
        if (
            posthog.config.session_recording?.blockClass !== undefined &&
            typeof posthog.config.session_recording?.blockClass !== 'string'
        ) {
            warnings.push(
                "The extension's PII masking tool doesn't support non-string `session_recording.blockClass`. If you want to use PII masking, please set it to a string, or file a feature request at https://posthog.com/roadmap."
            )
        }

        if (
            posthog.config.session_recording?.maskTextClass !== undefined &&
            typeof posthog.config.session_recording?.maskTextClass !== 'string'
        ) {
            warnings.push(
                "The extension's PII masking tool doesn't support non-string `session_recording.maskTextClass`. If you want to use PII masking, please set it to a string, or file a feature request at https://posthog.com/roadmap."
            )
        }

        if (
            posthog.config.session_recording?.maskTextSelector !== undefined &&
            typeof posthog.config.session_recording?.maskTextSelector !== 'string'
        ) {
            warnings.push(
                "The extension's PII masking tool doesn't support non-string `session_recording.maskTextSelector`. If you want to use PII masking, please set it to a string, or file a feature request at https://posthog.com/roadmap."
            )
        }
    }

    return warnings
}

export const DEFAULT_PII_MASKING_COLOR = '#888888'

/** The document, with every open shadow root and same-origin iframe in it. A screenshot renders all of them. */
function styleRoots(root: Document | ShadowRoot): (Document | ShadowRoot)[] {
    const roots = [root]
    root.querySelectorAll('*').forEach((element) => {
        if (element.hasAttribute(OVERLAY_ROOT_ATTRIBUTE)) {
            return
        }

        // A cross-origin iframe has no `contentDocument`, and a screenshot can't show its content either.
        const nested = element.shadowRoot ?? (element as Partial<HTMLIFrameElement>).contentDocument
        if (nested) {
            roots.push(...styleRoots(nested))
        }
    })
    return roots
}

function applyStylesheetToRoot(root: Document | ShadowRoot, styleId: string, css: string | null): void {
    const existing = root.getElementById(styleId)
    if (css === null) {
        existing?.remove()
        return
    }

    if (existing) {
        if (existing.textContent !== css) {
            existing.textContent = css
        }

        return
    }

    const parent = 'head' in root ? root.head : root
    const styleElement = (root.ownerDocument ?? root).createElement('style')
    styleElement.id = styleId
    styleElement.textContent = css
    parent?.appendChild(styleElement)
}

/** Adds, updates or removes the masking preview stylesheet in the page, its open shadow roots and same-origin iframes. */
export function applyPiiMaskingStylesheet(
    styleId: string,
    enabled: boolean,
    color: string,
    posthog: PostHog | null
): void {
    const css = enabled ? generatePiiMaskingCSS(color, posthog) : null
    styleRoots(document).forEach((root) => applyStylesheetToRoot(root, styleId, css))
}

let reapplyPiiMasking: (() => void | Promise<void>) | null = null

/**
 * The page can receive the project's masking settings, or add a shadow root or an iframe, after the tools start.
 * So each capture applies the masks again.
 */
export function onBeforePageCapture(reapply: () => void | Promise<void>): () => void {
    reapplyPiiMasking = reapply
    return () => {
        if (reapplyPiiMasking === reapply) {
            reapplyPiiMasking = null
        }
    }
}

export async function refreshPiiMasking(): Promise<void> {
    await reapplyPiiMasking?.()
}
