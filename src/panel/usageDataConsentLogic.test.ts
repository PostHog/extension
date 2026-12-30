import { expectLogic } from 'kea-test-utils'

import { asksForUsageData, getUsageDataAnswer } from '~/browser/usageDataConsent'
import { initKeaTests } from '~/test/initKeaTests'

import { usageDataConsentLogic } from './usageDataConsentLogic'

vi.mock('~/browser/extensionBrowser', () => ({
    getActiveTab: vi.fn(async () => null),
    getStoredUiHost: vi.fn(async () => null),
    hasHostPermission: vi.fn(async () => false),
    onActiveTabChange: vi.fn(() => () => undefined),
    setStoredUiHost: vi.fn(async () => undefined),
}))
vi.mock('~/browser/usageDataConsent', () => ({
    asksForUsageData: vi.fn(),
    getUsageDataAnswer: vi.fn(),
    isUsageDataAllowed: vi.fn(async () => false),
    onUsageDataConsentChange: vi.fn(() => () => undefined),
}))

test.each([
    { browser: 'Chrome or Firefox', asks: false, saved: null, answer: null },
    { browser: 'Safari, before an answer', asks: true, saved: null, answer: 'unanswered' },
    { browser: 'Safari, after a no', asks: true, saved: false, answer: false },
])('in $browser the answer is $answer', async ({ asks, saved, answer }) => {
    vi.mocked(asksForUsageData).mockReturnValue(asks)
    vi.mocked(getUsageDataAnswer).mockResolvedValue(saved)
    initKeaTests()

    const logic = usageDataConsentLogic()
    logic.mount()
    await expectLogic(logic).toFinishAllListeners()

    expect(logic.values.answer).toBe(answer)
    logic.unmount()
})
