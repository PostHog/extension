import { expectLogic } from 'kea-test-utils'
import type { MockInstance } from 'vitest'

import { flagsToolbarLogic } from '~/shared/flags/flagsToolbarLogic'
import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'
import { CombinedFeatureFlagAndValueType } from '~/types'

// The toolbar logger mirrors intentional error/auth paths to the console (its job on
// websites); tests exercise those paths on purpose, so stub the boundary.
vi.mock('~/shared/toolbarLogger', () => ({
    toolbarLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const featureFlags = [
    { feature_flag: { key: 'flag 1' } },
    { feature_flag: { key: 'flag 2' } },
    { feature_flag: { key: 'flag 3', name: 'mentions 2' } },
] as CombinedFeatureFlagAndValueType[]

const featureFlagsWithExtraInfo = [
    { currentValue: undefined, hasOverride: false, hasVariants: false, feature_flag: { key: 'flag 1' } },
    { currentValue: undefined, hasOverride: false, hasVariants: false, feature_flag: { key: 'flag 2' } },
    {
        currentValue: undefined,
        hasOverride: false,
        hasVariants: false,
        feature_flag: { key: 'flag 3', name: 'mentions 2' },
    },
]

describe('toolbar featureFlagsLogic', () => {
    let logic: ReturnType<typeof flagsToolbarLogic.build>
    let consoleErrorSpy: MockInstance
    let consoleWarnSpy: MockInstance

    beforeEach(() => {
        // The token-expiry test exercises auth failure paths that toolbarLogger
        // reports to the console by design
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve(featureFlags),
            } as any as Response)
        )
    })

    beforeEach(async () => {
        initKeaTests()
        mountSignedInConfig()
        logic = flagsToolbarLogic()
        logic.mount()
        await expectLogic(logic, () => logic.actions.getUserFlags()).toFinishAllListeners()
    })

    afterEach(() => {
        consoleErrorSpy.mockRestore()
        consoleWarnSpy.mockRestore()
    })

    it('has expected defaults', () => {
        expectLogic(logic).toMatchValues({
            userFlags: featureFlags,
            searchTerm: '',
            filteredFlags: featureFlagsWithExtraInfo,
        })
    })

    it('uses posthog client values if present', async () => {
        const flags = {
            'flag 1': false,
            'flag 2': true,
            'flag 3': 'value',
        }
        await expectLogic(logic, () => {
            logic.actions.setFeatureFlagValueFromPostHogClient(Object.keys(flags), flags)
        }).toMatchValues({
            userFlags: featureFlags,
            searchTerm: '',
            filteredFlags: [
                { currentValue: false, hasOverride: false, hasVariants: false, feature_flag: { key: 'flag 1' } },
                { currentValue: true, hasOverride: false, hasVariants: false, feature_flag: { key: 'flag 2' } },
                {
                    currentValue: 'value',
                    hasOverride: false,
                    hasVariants: false,
                    feature_flag: { key: 'flag 3', name: 'mentions 2' },
                },
            ],
        })
    })

    it('can filter the flags', async () => {
        await expectLogic(logic, () => {
            logic.actions.setSearchTerm('2')
        }).toMatchValues({
            filteredFlags: [
                { currentValue: undefined, hasOverride: false, hasVariants: false, feature_flag: { key: 'flag 2' } },
                {
                    currentValue: undefined,
                    feature_flag: {
                        key: 'flag 3',
                        name: 'mentions 2',
                    },
                    hasOverride: false,
                    hasVariants: false,
                },
            ],
        })
    })

    it('expires the session when PostHog ended it', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({}) } as any as Response)
        )
        await expectLogic(logic, () => {
            logic.actions.getUserFlags()
        }).toDispatchActions([toolbarConfigLogic.actionTypes.tokenExpired])
    })
})
