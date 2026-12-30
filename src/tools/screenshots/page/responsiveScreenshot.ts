import { toolbarLogger } from '~/lib/toolbarLogger'
import { captureToolbarException } from '~/lib/toolbarPosthogJS'
import { delay } from '~/lib/utils/async'
import { toError } from '~/lib/utils/toError'
import { TOOLBAR_ROOT_ATTRIBUTE } from '~/tools/elements/elementUtils'
import { refreshPiiMasking } from '~/tools/masking/piiMaskingStyles'

import { BLANK_IMAGE } from './captureElementImage'
import { captureElementScreenshot } from './screenshot'

export const RESPONSIVE_CAPTURE_WIDTHS = [320, 375, 425, 768, 1024, 1440, 1920]

const PER_WIDTH_SETTLE_TIMEOUT_MS = 4000

const CANVAS_SIZE_ATTR = 'data-ph-canvas-size'

export interface WidthCapture {
    width: number
    blob: Blob
}

const NO_SCRIPTS = 'allow-same-origin'

/** Safari also stops our own listeners in a document without scripts, so waiting for one of its images never ends. */
function runsOurListeners(doc: Document): boolean {
    let hasRun = false
    const target = doc.createElement('i')
    target.addEventListener('test', () => (hasRun = true), { once: true })
    target.dispatchEvent(new Event('test'))

    return hasRun
}

/** Keeps the page's own code from running again in a copy that allows scripts. The `<script>` tags are gone already. */
function removePageCode(root: Element): void {
    for (const element of [root, ...root.querySelectorAll('*')]) {
        for (const name of element.getAttributeNames()) {
            if (name.toLowerCase().startsWith('on')) {
                element.removeAttribute(name)
            }
        }
    }

    root.querySelectorAll('iframe').forEach((frame) => frame.setAttribute('sandbox', NO_SCRIPTS))
    root.querySelectorAll('object, embed').forEach((plugin) => plugin.remove())
}

async function buildReflowIframe(width: number): Promise<HTMLIFrameElement> {
    const iframe = await openReflowIframe(width, NO_SCRIPTS)
    if (!iframe.contentDocument || runsOurListeners(iframe.contentDocument)) {
        return iframe
    }

    iframe.remove()
    return await openReflowIframe(width, `${NO_SCRIPTS} allow-scripts`)
}

async function openReflowIframe(width: number, sandbox: string): Promise<HTMLIFrameElement> {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('sandbox', sandbox)
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('tabindex', '-1')
    iframe.style.cssText = `position:fixed;top:0;left:-100000px;width:${width}px;height:${window.innerHeight}px;border:0;`

    // Firefox 140 loads the blank document later than Chrome, and it replaces what the iframe holds by then.
    const loaded = new Promise((resolve) => iframe.addEventListener('load', resolve, { once: true }))
    document.body.appendChild(iframe)
    await Promise.race([loaded, delay(PER_WIDTH_SETTLE_TIMEOUT_MS)])

    return iframe
}

function populateIframe(iframe: HTMLIFrameElement): void {
    const doc = iframe.contentDocument
    if (!doc) {
        throw new Error('Reflow iframe has no document')
    }

    const importedHtml = doc.importNode(document.documentElement, true)

    importedHtml.querySelectorAll('script, noscript').forEach((node) => node.remove())
    importedHtml.querySelectorAll(`[${TOOLBAR_ROOT_ATTRIBUTE}]`).forEach((node) => node.remove())

    removePageCode(importedHtml)

    let head = importedHtml.querySelector('head')
    if (!head) {
        head = doc.createElement('head')
        importedHtml.insertBefore(head, importedHtml.firstChild)
    }

    const base = doc.createElement('base')
    base.href = document.baseURI
    head.insertBefore(base, head.firstChild)

    // Safari shows nothing in a document whose root element was replaced, so the root stays.
    const root = doc.documentElement
    for (const { name, value } of importedHtml.attributes) {
        root.setAttribute(name, value)
    }

    root.replaceChildren(...importedHtml.childNodes)

    copyCanvases(doc)
}

function adoptCanvasSizing(doc: Document, rules: string[]): void {
    const view = doc.defaultView
    if (!view || rules.length === 0) {
        return
    }

    try {
        const sheet = new view.CSSStyleSheet()
        sheet.replaceSync(rules.join('\n'))
        doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]
    } catch {}
}

function copyCanvases(doc: Document): void {
    const liveCanvases = document.querySelectorAll('canvas')
    const clonedCanvases = doc.querySelectorAll('canvas')
    const sizingRules: string[] = []
    clonedCanvases.forEach((cloned, index) => {
        const live = liveCanvases[index] as HTMLCanvasElement | undefined
        if (!live || live.width === 0 || live.height === 0) {
            return
        }

        cloned.setAttribute(CANVAS_SIZE_ATTR, String(index))
        sizingRules.push(
            `:where([${CANVAS_SIZE_ATTR}="${index}"]) { width: ${live.width}px; aspect-ratio: ${live.width} / ${live.height}; }`
        )
        try {
            const clonedCanvas = cloned
            clonedCanvas.width = live.width
            clonedCanvas.height = live.height
            clonedCanvas.getContext('2d')?.drawImage(live, 0, 0)
        } catch {}
    })
    adoptCanvasSizing(doc, sizingRules)
}

function waitForResource(el: HTMLLinkElement | HTMLImageElement, isReady: boolean): Promise<void> {
    if (isReady) {
        return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
        el.addEventListener('load', () => resolve(), { once: true })
        el.addEventListener('error', () => resolve(), { once: true })
    })
}

function blankImages(doc: Document, urls: Set<string>): void {
    for (const image of Array.from(doc.images)) {
        if (urls.has(image.src)) {
            image
                .closest('picture')
                ?.querySelectorAll('source')
                .forEach((source) => {
                    source.srcset = ''
                })
            image.srcset = ''
            image.src = BLANK_IMAGE
        }
    }
}

function collectStalledImages(doc: Document, urls: Set<string>): void {
    for (const image of Array.from(doc.images)) {
        if (!image.complete && image.loading !== 'lazy') {
            urls.add(image.src)
        }
    }
}

async function waitForSettle(iframe: HTMLIFrameElement): Promise<void> {
    const doc = iframe.contentDocument
    if (!doc) {
        return
    }

    const settled = (async (): Promise<void> => {
        const links = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]'))
        await Promise.all(links.map((link) => waitForResource(link, !!link.sheet)))
        await delay(0)
        try {
            await doc.fonts?.ready
        } catch {}

        iframe.style.height = `${doc.documentElement.scrollHeight}px`
        await delay(150)
        await Promise.all(
            Array.from(doc.images)
                .filter((img) => img.src !== BLANK_IMAGE)
                .map((img) => waitForResource(img, img.complete))
        )
    })()

    await Promise.race([settled, delay(PER_WIDTH_SETTLE_TIMEOUT_MS)])
}

async function captureWidth(width: number, stalledImageUrls: Set<string>): Promise<Blob> {
    const iframe = await buildReflowIframe(width)
    try {
        populateIframe(iframe)
        const doc = iframe.contentDocument
        if (!doc) {
            throw new Error('Reflow iframe document went away')
        }

        blankImages(doc, stalledImageUrls)
        await waitForSettle(iframe)
        collectStalledImages(doc, stalledImageUrls)
        blankImages(doc, stalledImageUrls)
        return await captureElementScreenshot(doc.documentElement, {
            pixelRatio: 1,
            width,
            height: doc.documentElement.scrollHeight,
            backgroundColor: '#ffffff',
        })
    } finally {
        iframe.remove()
    }
}

export async function captureResponsiveScreenshots(
    widths: number[] = RESPONSIVE_CAPTURE_WIDTHS,
    onProgress?: (done: number, total: number) => void
): Promise<WidthCapture[]> {
    // Each capture copies the page with its current styles, so the masks must be up to date first.
    await refreshPiiMasking()
    const captures: WidthCapture[] = []
    const failures: { width: number; error: Error }[] = []
    let attempted = 0
    const stalledImageUrls = new Set<string>()
    for (const width of widths) {
        try {
            const blob = await captureWidth(width, stalledImageUrls)
            captures.push({ width, blob })
        } catch (e) {
            const error = toError(e, `Responsive heatmap capture failed at ${width}px`)
            failures.push({ width, error })
            toolbarLogger.warn('responsive_screenshot', 'Width capture failed', {
                width,
                error: error.message,
            })
        }

        attempted++
        onProgress?.(attempted, widths.length)
    }

    // One exception per run, not one per width, so the occurrence count equals the number of
    // partly-failed captures rather than the number of widths a page happens to fail at.
    if (failures.length > 0) {
        captureToolbarException(failures[0].error, 'responsive_screenshot', {
            failed_widths: failures.map((failure) => failure.width),
            captured_count: captures.length,
            requested_count: widths.length,
        })
    }

    return captures
}
