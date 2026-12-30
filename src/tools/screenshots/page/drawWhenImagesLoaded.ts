import type { CaptureImageOptions } from './captureElementImage'

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'
const DATA_IMAGE_IN_CSS = /url\(\s*["']?(data:image\/[^"')]+)/g

// The room for the checks, below the page and outside the picture.
const CHECK_HEIGHT = 1
// Only ends the wait when WebKit never loads an image. The picture then misses that image.
const LOAD_TIMEOUT_MS = 5000
// WebKit skips an element that is fully transparent, and then doesn't decode its image. This is too little to see.
const ALMOST_TRANSPARENT = 0.001

/** The images that the SVG carries, except the broken ones, which would never load. */
async function findImages(svg: SVGSVGElement): Promise<string[]> {
    const urls = new Set<string>()
    for (const image of svg.querySelectorAll('img')) {
        urls.add(image.src)
    }

    for (const image of svg.querySelectorAll('image')) {
        urls.add(image.href.baseVal)
    }

    const styles = [
        ...Array.from(svg.querySelectorAll('[style]'), (element) => element.getAttribute('style')),
        ...Array.from(svg.querySelectorAll('style'), (element) => element.textContent),
    ]
    for (const [, url] of styles.flatMap((style) => [...(style ?? '').matchAll(DATA_IMAGE_IN_CSS)])) {
        urls.add(url)
    }

    const loaded = await Promise.all(
        [...urls].map(async (url) => {
            const image = new Image()
            image.src = url
            return (
                url.startsWith('data:') &&
                (await image.decode().then(
                    () => true,
                    () => false
                ))
            )
        })
    )
    return [...urls].filter((_, index) => loaded[index])
}

/** A one pixel window on a black box. The image is in front of the box, and pushes it out when it has loaded. */
function createCheck(url: string): HTMLElement {
    const check = document.createElementNS(HTML_NAMESPACE, 'div')
    check.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;display:flex'

    const image = document.createElementNS(HTML_NAMESPACE, 'img') as HTMLImageElement
    image.decoding = 'sync'
    image.src = url
    image.style.cssText = `flex:none;opacity:${ALMOST_TRANSPARENT}`

    const box = document.createElementNS(HTML_NAMESPACE, 'div')
    box.style.cssText = 'flex:none;width:1px;height:1px;background:black'

    check.append(image, box)
    return check
}

async function addChecks(svg: SVGSVGElement): Promise<void> {
    const { width, height } = svg.viewBox.baseVal
    const page = svg.querySelector('foreignObject')
    if (!page) {
        return
    }

    const urls = await findImages(svg)
    for (const image of svg.querySelectorAll('img')) {
        image.decoding = 'sync'
    }

    page.setAttribute('height', `${height}`)
    svg.setAttribute('height', `${height + CHECK_HEIGHT}`)
    svg.setAttribute('viewBox', `0 0 ${width} ${height + CHECK_HEIGHT}`)

    const checks = document.createElementNS(HTML_NAMESPACE, 'div')
    checks.style.cssText = `position:relative;top:${height}px;width:1px;height:${CHECK_HEIGHT}px;background:white`
    checks.append(...urls.map(createCheck))

    // It starts at the top, because WebKit 621 (Safari 18) draws positioned elements as if every `foreignObject` did.
    const layer = document.createElementNS(svg.namespaceURI, 'foreignObject')
    layer.setAttribute('width', '1')
    layer.setAttribute('height', `${height + CHECK_HEIGHT}`)
    layer.append(checks)
    svg.append(layer)
}

/** Whether no box shows. Drawing the checks also makes WebKit decode the images, before they are drawn in the page. */
function areImagesLoaded(svg: HTMLImageElement): boolean {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1

    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) {
        return true
    }

    context.drawImage(svg, 0, CHECK_HEIGHT - svg.height)
    const [red] = context.getImageData(0, 0, 1, 1).data
    return red > 127
}

async function drawPage(context: CanvasRenderingContext2D, svg: HTMLImageElement): Promise<void> {
    const deadline = performance.now() + LOAD_TIMEOUT_MS
    while (!areImagesLoaded(svg) && performance.now() < deadline) {
        await new Promise(requestAnimationFrame)
    }

    const { width, height } = context.canvas
    context.drawImage(svg, 0, 0, width, (height * svg.height) / (svg.height - CHECK_HEIGHT))
}

/**
 * Only Safari needs this. A picture of the page is drawn from an SVG that carries the page's images. WebKit says that the
 * SVG has loaded before the images in it have, and it decodes the large ones even later. An image that is late is
 * missing from the picture. Nothing outside the SVG can ask about its images, so each one gets a check that shows in
 * the drawing.
 */
export const drawWhenImagesLoaded: Pick<CaptureImageOptions, 'prepareSvg' | 'drawSvg'> = {
    prepareSvg: addChecks,
    drawSvg: drawPage,
}
