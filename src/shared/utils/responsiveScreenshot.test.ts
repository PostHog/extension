import type { Mock } from 'vitest'

import { BLANK_IMAGE } from '~/lib/utils/captureElementImage'
import { captureResponsiveScreenshots } from '~/shared/utils/responsiveScreenshot'

vi.mock('~/shared/utils/screenshot', () => ({
    captureElementScreenshot: vi.fn(() => Promise.reject(new Error('capture failed'))),
}))
vi.mock('~/shared/toolbarPosthogJS', () => ({
    captureToolbarException: vi.fn(),
}))
vi.mock('~/shared/toolbarLogger', () => ({
    toolbarLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const { captureElementScreenshot } = await vi.importMock<any>('~/shared/utils/screenshot')
const { captureToolbarException } = await vi.importMock<any>('~/shared/toolbarPosthogJS')
const { toolbarLogger } = await vi.importMock<any>('~/shared/toolbarLogger')

describe('captureResponsiveScreenshots', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        ;(captureElementScreenshot as Mock).mockImplementation(() => Promise.reject(new Error('capture failed')))
        ;(captureToolbarException as Mock).mockClear()
        ;(toolbarLogger.warn as Mock).mockClear()
    })
    afterEach(() => {
        vi.useRealTimers()
        document.body.innerHTML = ''
    })

    it('skips every failed width and resolves to an empty array instead of throwing', async () => {
        const onProgress = vi.fn()
        const promise = captureResponsiveScreenshots([320, 768, 1440], onProgress)
        await vi.runAllTimersAsync()

        await expect(promise).resolves.toEqual([])
        expect(onProgress).toHaveBeenCalledTimes(3)
        expect(onProgress).toHaveBeenLastCalledWith(3, 3)
    })

    it('reports the failed widths once per run instead of swallowing them', async () => {
        const promise = captureResponsiveScreenshots([320, 768, 1440])
        await vi.runAllTimersAsync()
        await promise

        expect(toolbarLogger.warn).toHaveBeenCalledTimes(3)
        expect(captureToolbarException).toHaveBeenCalledTimes(1)
        expect(captureToolbarException).toHaveBeenCalledWith(expect.any(Error), 'responsive_screenshot', {
            failed_widths: [320, 768, 1440],
            captured_count: 0,
            requested_count: 3,
        })
    })

    it('copies the look of the page, and none of its code', async () => {
        document.documentElement.className = 'dark'
        document.body.innerHTML = '<p onclick="track()">Pricing</p><iframe></iframe><script>track()</script>'
        const copies: string[] = []
        ;(captureElementScreenshot as Mock).mockImplementation((root: HTMLElement) => {
            copies.push(root.outerHTML)
            return Promise.resolve(new Blob())
        })

        const promise = captureResponsiveScreenshots([320])
        await vi.runAllTimersAsync()
        await promise
        document.documentElement.removeAttribute('class')

        expect(copies).toEqual([expect.stringMatching(/^<html[^>]* class="dark"/)])
        expect(copies[0]).toContain('<p>Pricing</p><iframe sandbox="allow-same-origin"></iframe>')
        expect(copies[0]).not.toContain('track()')
    })

    it('waits for a stalled image once and leaves it blank at every width', async () => {
        const image = document.createElement('img')
        image.src = 'https://example.com/stalled.png'
        document.body.appendChild(image)
        const capturedSources: (string | null)[] = []
        ;(captureElementScreenshot as Mock).mockImplementation(async (element: HTMLElement) => {
            capturedSources.push(element.querySelector('img')?.getAttribute('src') ?? null)
            return new Blob()
        })

        const started = Date.now()
        const elapsed = captureResponsiveScreenshots([320, 768, 1440]).then(() => Date.now() - started)
        await vi.runAllTimersAsync()

        expect(await elapsed).toBeLessThan(2 * 4000)
        expect(capturedSources).toEqual([BLANK_IMAGE, BLANK_IMAGE, BLANK_IMAGE])
    })

    it('captures the page when the browser replaces the document of a new iframe as it loads', async () => {
        document.body.innerHTML = '<h1>Pricing</h1>'
        const appendChild = document.body.appendChild.bind(document.body)
        vi.spyOn(document.body, 'appendChild').mockImplementationOnce((iframe) => {
            iframe.addEventListener('load', () => (iframe as HTMLIFrameElement).contentDocument?.body.replaceChildren())
            return appendChild(iframe)
        })
        const capturedTexts: (string | null)[] = []
        ;(captureElementScreenshot as Mock).mockImplementation(async (element: HTMLElement) => {
            capturedTexts.push(element.textContent)
            return new Blob()
        })

        const promise = captureResponsiveScreenshots([320])
        await vi.runAllTimersAsync()
        await promise

        expect(capturedTexts).toEqual(['Pricing'])
    })
})
