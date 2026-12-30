import { OVERLAY_ROOT_ATTRIBUTE } from '~/tools/elements/elementUtils'

import { waitForPageToSettle } from './flagComparison'

const STEP_MS = 100

describe('waitForPageToSettle', () => {
    let pageElement: HTMLElement
    let overlayRoot: HTMLElement

    beforeEach(() => {
        vi.useFakeTimers()
        pageElement = document.createElement('main')
        overlayRoot = document.createElement('div')
        overlayRoot.setAttribute(OVERLAY_ROOT_ATTRIBUTE, '')
        document.body.append(pageElement, overlayRoot)
    })

    afterEach(() => {
        pageElement.remove()
        overlayRoot.remove()
        vi.useRealTimers()
    })

    async function settledAfterMs(mutateAtMs: number[], target: () => HTMLElement): Promise<number> {
        let settled = false
        void waitForPageToSettle(1000, 8000).then(() => (settled = true))
        for (let elapsed = 0; elapsed <= 10000; elapsed += STEP_MS) {
            if (settled) {
                return elapsed
            }

            if (mutateAtMs.includes(elapsed)) {
                target().append(document.createElement('span'))
            }

            await vi.advanceTimersByTimeAsync(STEP_MS)
        }

        throw new Error('The page never settled')
    }

    const everyHalfSecond = Array.from({ length: 20 }, (_, index) => index * 500)

    test.each([
        { scenario: 'a quiet page settles after the quiet period', mutateAtMs: [], inOverlay: false, settlesAt: 1000 },
        { scenario: 'a page change restarts the quiet period', mutateAtMs: [500], inOverlay: false, settlesAt: 1500 },
        {
            scenario: 'a page that keeps changing settles at the cap',
            mutateAtMs: everyHalfSecond,
            inOverlay: false,
            settlesAt: 8000,
        },
        {
            scenario: "the overlay's own changes do not count",
            mutateAtMs: everyHalfSecond,
            inOverlay: true,
            settlesAt: 1000,
        },
    ])('$scenario', async ({ mutateAtMs, inOverlay, settlesAt }) => {
        await expect(settledAfterMs(mutateAtMs, () => (inOverlay ? overlayRoot : pageElement))).resolves.toEqual(
            settlesAt
        )
    })
})
