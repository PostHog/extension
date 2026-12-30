import { waitFor } from '@testing-library/react'
import { expectLogic } from 'kea-test-utils'
import type { PostHog } from 'posthog-js'

import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { internalPosthog } from '~/lib/internalPosthog'
import { visibleMenuLogic } from '~/page/visibleMenuLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'
import type { FlagInfo } from '~/tools/flags/flagInfo'
import { captureElementScreenshot } from '~/tools/screenshots/page/screenshot'

import { flagComparisonLogic } from './flagComparisonLogic'

vi.mock('~/lib/logger', () => ({
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
// jsdom cannot rasterize a page, and the real settle wait only measures DOM quiet time.
vi.mock('~/tools/screenshots/page/screenshot', () => ({ captureElementScreenshot: vi.fn() }))
vi.mock('./flagComparison', async () => ({
    ...(await vi.importActual<object>('./flagComparison')),
    waitForPageToSettle: vi.fn(() => Promise.resolve()),
}))

const flag: FlagInfo = {
    key: 'new-checkout',
    id: 1,
    value: false,
    currentValue: false,
    hasOverride: false,
    variants: [],
    payloadOverride: null,
}

const userOverrides = { 'other-flag': 'test' }
const userPayloads = { 'other-flag': { color: 'blue' } }

const multivariateFlag: FlagInfo = {
    ...flag,
    variants: [
        { key: 'control', name: null, rolloutPercentage: 50 },
        { key: 'test', name: null, rolloutPercentage: 50 },
    ],
}

function failureReasons(): unknown[] {
    return vi
        .mocked(internalPosthog.capture)
        .mock.calls.filter(([event]) => event === ANALYTICS_EVENTS.FLAG_COMPARISON_FAILED)
        .map(([, properties]) => properties?.reason)
}

describe('flagComparisonLogic', () => {
    let persisted: Record<string, unknown>
    let flagWrites: unknown[]
    let logic: ReturnType<typeof flagComparisonLogic.build>
    let unmountMenu: () => void
    let posthog: PostHog

    function mountLogics(): void {
        initKeaTests()

        mountSignedInConfig({ posthog })
        visibleMenuLogic.mount()
        logic = flagComparisonLogic()
        unmountMenu = logic.mount()
    }

    beforeEach(() => {
        persisted = {
            $override_feature_flags: userOverrides,
            $override_feature_flag_payloads: userPayloads,
        }
        flagWrites = []
        posthog = {
            get_property: (key: string) => persisted[key],
            featureFlags: {
                overrideFeatureFlags: (options: { flags?: unknown; payloads?: unknown }) => {
                    if ('flags' in options) {
                        flagWrites.push(options.flags)
                        persisted.$override_feature_flags = options.flags === false ? undefined : options.flags
                    }

                    if ('payloads' in options) {
                        persisted.$override_feature_flag_payloads = options.payloads
                    }
                },
            },
        } as unknown as PostHog
        vi.spyOn(internalPosthog, 'capture').mockImplementation(() => undefined)

        mountLogics()
    })

    test.each([
        {
            outcome: 'restores the overrides when the capture fails',
            flagOverrides: userOverrides,
            secondCapture: () => Promise.reject(new Error('Cross-origin font')),
            expectedOverrides: userOverrides,
            expectsComparison: false,
            failureReasons: ['capture_failed'],
        },
        {
            outcome: 'restores no overrides when there were none',
            flagOverrides: undefined,
            secondCapture: () => Promise.resolve(new Blob(['on page'])),
            expectedOverrides: undefined,
            expectsComparison: true,
            failureReasons: [],
        },
        {
            outcome: 'keeps a logout that cleared the overrides during the capture',
            flagOverrides: userOverrides,
            secondCapture: () => {
                persisted.$override_feature_flags = undefined
                return Promise.resolve(new Blob(['on page']))
            },
            expectedOverrides: undefined,
            expectsComparison: false,
            failureReasons: ['overrides_changed'],
        },
    ])('$outcome', async (row) => {
        const { flagOverrides, secondCapture, expectedOverrides, expectsComparison } = row
        persisted.$override_feature_flags = flagOverrides
        vi.mocked(captureElementScreenshot)
            .mockResolvedValueOnce(new Blob(['off']))
            .mockImplementationOnce(secondCapture)

        await expectLogic(logic, () => logic.actions.compareFlag(flag)).toFinishAllListeners()

        expect(persisted).toEqual({
            $override_feature_flags: expectedOverrides,
            $override_feature_flag_payloads: userPayloads,
        })
        expect(logic.values.comparison?.captures.map(({ url }) => url.split(':')[0]) ?? null).toEqual(
            expectsComparison ? ['data', 'data'] : null
        )
        expect(failureReasons()).toEqual(row.failureReasons)
    })

    test('captures each variant of a multivariate flag and compares each with off', async () => {
        vi.mocked(captureElementScreenshot)
            .mockResolvedValueOnce(new Blob(['aaa']))
            .mockResolvedValueOnce(new Blob(['aaa']))
            .mockResolvedValueOnce(new Blob(['bbb']))

        await expectLogic(logic, () => logic.actions.compareFlag(multivariateFlag)).toFinishAllListeners()

        expect(flagWrites).toEqual([
            { ...userOverrides, [flag.key]: false },
            { ...userOverrides, [flag.key]: 'control' },
            { ...userOverrides, [flag.key]: 'test' },
            userOverrides,
        ])
        expect(logic.values.comparison?.captures.map((capture) => capture.sameAsOff)).toEqual([true, true, false])
        expect(logic.values.comparison?.identical).toBe(false)
        expect(logic.values.afterCapture?.value).toEqual('control')

        logic.actions.setAfterValue('test')
        expect(logic.values.afterCapture?.value).toEqual('test')
    })

    test('restores the overrides when the page unloads during a capture', async () => {
        let releaseCapture: (blob: Blob) => void = () => {}
        vi.mocked(captureElementScreenshot)
            .mockResolvedValueOnce(new Blob(['off']))
            .mockImplementationOnce(() => new Promise((resolve) => (releaseCapture = resolve)))

        logic.actions.compareFlag(flag)
        await waitFor(() => expect(captureElementScreenshot).toHaveBeenCalledTimes(2))
        expect(persisted.$override_feature_flags).toEqual({ ...userOverrides, [flag.key]: true })

        window.dispatchEvent(new Event('pagehide'))
        expect(persisted.$override_feature_flags).toEqual(userOverrides)

        releaseCapture(new Blob(['on page']))
        await expectLogic(logic).toFinishAllListeners()
    })

    test('restores the overrides when a capture never finishes, and starts no capture until it ends', async () => {
        let releaseStalledCapture: (blob: Blob) => void = () => {}
        vi.useFakeTimers()
        try {
            vi.mocked(captureElementScreenshot)
                .mockResolvedValueOnce(new Blob(['off']))
                .mockReturnValueOnce(new Promise((resolve) => (releaseStalledCapture = resolve)))

            logic.actions.compareFlag(flag)
            await vi.waitFor(() => expect(captureElementScreenshot).toHaveBeenCalledTimes(2))
            await vi.advanceTimersByTimeAsync(20000)

            expect(persisted.$override_feature_flags).toEqual(userOverrides)
            expect(logic.values.comparingFlagKey).toBeNull()

            const writesBeforeRetry = flagWrites.length
            logic.actions.compareFlag(flag)
            await vi.advanceTimersByTimeAsync(0)
            expect(captureElementScreenshot).toHaveBeenCalledTimes(2)
            expect(flagWrites).toHaveLength(writesBeforeRetry)
            expect(failureReasons()).toEqual(['capture_timeout', 'capture_still_running'])
        } finally {
            releaseStalledCapture(new Blob(['late']))
            vi.useRealTimers()
        }

        await expectLogic(logic).toFinishAllListeners()
    })

    test('shows the comparison when the flags menu closes during the capture', async () => {
        vi.mocked(captureElementScreenshot).mockResolvedValue(new Blob(['page']))

        logic.actions.compareFlag(flag)
        unmountMenu()
        await expectLogic(logic).toFinishAllListeners()

        expect(logic.values.comparison).toMatchObject({ flagKey: flag.key, identical: true })
        // The panel shows the comparison, and a menu on the page would turn off its heatmap.
        expect(visibleMenuLogic.values.visibleMenu).toEqual('none')
    })
})
