import { expectLogic } from 'kea-test-utils'
import type { Mock } from 'vitest'

import { toolbarConfigLogic } from '~/lib/toolbarConfigLogic'
import { currentPageLogic } from '~/page/currentPageLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

import { heatmapCaptureLogic } from './heatmapCaptureLogic'

vi.mock('~/lib/toolbarLogger', () => ({
    toolbarLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('~/tools/screenshots/page/screenshot', () => ({
    captureElementScreenshot: vi.fn(() => Promise.resolve(new Blob(['fake-image'], { type: 'image/jpeg' }))),
}))
vi.mock('@posthog/quill', async () => ({
    ...(await vi.importActual<object>('@posthog/quill')),
    toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}))
vi.mock('~/tools/screenshots/page/responsiveScreenshot', () => ({
    RESPONSIVE_CAPTURE_WIDTHS: [320, 768, 1440],
    captureResponsiveScreenshots: vi.fn(),
}))

const { captureResponsiveScreenshots } = await vi.importMock<any>('~/tools/screenshots/page/responsiveScreenshot')
const { toast } = await vi.importMock<any>('@posthog/quill')

const jpeg = (): Blob => new Blob(['fake-image'], { type: 'image/jpeg' })

const mockCaptureResponse = (): void => {
    global.fetch = vi.fn(() =>
        Promise.resolve({
            ok: true,
            status: 201,
            json: () => Promise.resolve({ id: 'uuid-1', short_id: 'hm123' }),
        } as any as Response)
    )
}

describe('heatmapCaptureLogic', () => {
    let logic: ReturnType<typeof heatmapCaptureLogic.build>

    beforeEach(() => {
        initKeaTests()
        window.innerWidth = 1440
        ;(captureResponsiveScreenshots as Mock).mockReset()
        ;(toast.success as Mock).mockClear()
        ;(toast.warning as Mock).mockClear()
        mountSignedInConfig()
        logic = heatmapCaptureLogic()
        logic.mount()
        currentPageLogic.actions.setHref('https://app.example.com/dashboard')
    })

    describe.each(['https://app.example.com/dashboard', 'https://app.example.com/*'])('data URL %s', (dataUrl) => {
        it.each([
            {
                name: 'uploads one image per captured width as parallel images/widths arrays',
                captures: [
                    { width: 320, blob: jpeg() },
                    { width: 768, blob: jpeg() },
                    { width: 1440, blob: jpeg() },
                ],
                expectedWidths: ['320', '768', '1440'],
                expectedImageCount: 3,
                expectedSingleWidth: null as string | null,
            },
            {
                name: 'falls back to a single capture at the current width when no widths could be reflowed',
                captures: [] as { width: number; blob: Blob }[],
                expectedWidths: [] as string[],
                expectedImageCount: 0,
                expectedSingleWidth: '1440' as string | null,
            },
        ])('$name', async ({ captures, expectedWidths, expectedImageCount, expectedSingleWidth }) => {
            ;(captureResponsiveScreenshots as Mock).mockResolvedValue(captures)
            mockCaptureResponse()
            currentPageLogic.actions.setWildcardHref(dataUrl)

            await expectLogic(logic, () => {
                logic.actions.saveToPostHog()
            })
                .delay(0)
                .toDispatchActions(['saveToPostHog', 'saveToPostHogSuccess'])

            const [url, options] = (global.fetch as Mock).mock.calls[0]
            expect(url).toContain('/api/projects/2/saved/capture/')
            const body = options.body as FormData
            expect(body.get('url')).toBe('https://app.example.com/dashboard')
            expect(body.get('data_url')).toBe(dataUrl)
            expect(body.getAll('widths')).toEqual(expectedWidths)
            const images = body.getAll('images')
            expect(images).toHaveLength(expectedImageCount)
            expect(images.every((image) => image instanceof File)).toBe(true)
            expect(body.get('width')).toBe(expectedSingleWidth)
            expect(body.get('image') instanceof File).toBe(expectedSingleWidth !== null)
        })
    })

    it.each([
        {
            name: 'confirms a full capture with a plain success toast',
            captures: [
                { width: 320, blob: jpeg() },
                { width: 768, blob: jpeg() },
                { width: 1440, blob: jpeg() },
            ],
            expectedToast: 'success' as const,
            expectedMessage: 'Heatmap saved',
        },
        {
            name: 'warns that a partial capture only saved some widths',
            captures: [{ width: 320, blob: jpeg() }],
            expectedToast: 'warning' as const,
            expectedMessage:
                'Heatmap saved with 1 of 3 page widths. Saving again creates a new heatmap and retries all page widths.',
        },
        {
            name: 'warns that the fallback only saved the current window width',
            captures: [] as { width: number; blob: Blob }[],
            expectedToast: 'warning' as const,
            expectedMessage:
                'Heatmap saved at your current window width only. Saving again creates a new heatmap and retries all page widths.',
        },
    ])('$name', async ({ captures, expectedToast, expectedMessage }) => {
        ;(captureResponsiveScreenshots as Mock).mockResolvedValue(captures)
        mockCaptureResponse()

        await expectLogic(logic, () => {
            logic.actions.saveToPostHog()
        })
            .delay(0)
            .toDispatchActions(['saveToPostHog', 'saveToPostHogSuccess'])

        const quiet = expectedToast === 'success' ? toast.warning : toast.success
        expect(quiet).not.toHaveBeenCalled()
        expect(toast[expectedToast]).toHaveBeenCalledWith(
            expect.objectContaining({
                title: expectedMessage,
                action: expect.objectContaining({ label: 'Open in PostHog' }),
            })
        )

        const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
        const [{ action }] = (toast[expectedToast] as Mock).mock.calls[0]
        action.onClick()
        expect(openSpy).toHaveBeenCalledWith(`${toolbarConfigLogic.values.uiHost}/project/2/heatmaps/hm123`, '_blank')
        openSpy.mockRestore()
    })
})
