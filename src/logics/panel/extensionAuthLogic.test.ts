import { expectLogic } from 'kea-test-utils'

import { connect, fetchPanelContext } from '~/browser/backgroundClient'
import type { SignInResponse } from '~/messaging/backgroundMessages'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { initKeaTests } from '~/test/initKeaTests'

import { extensionAuthLogic } from './extensionAuthLogic'

vi.mock('~/browser/backgroundClient', () => ({ connect: vi.fn(), fetchPanelContext: vi.fn() }))
vi.mock('~/browser/extensionBrowser', () => ({
    getActiveTab: vi.fn(async () => null),
    getStoredUiHost: vi.fn(async () => 'https://eu.posthog.com'),
    hasHostPermission: vi.fn(async () => true),
    onActiveTabChange: vi.fn(() => () => undefined),
    setStoredUiHost: vi.fn(async () => undefined),
}))

describe('extensionAuthLogic', () => {
    let logic: ReturnType<typeof extensionAuthLogic.build>

    beforeEach(async () => {
        vi.spyOn(toolbarPosthogJS, 'capture').mockImplementation(() => undefined)
        vi.mocked(connect).mockReset()
        vi.mocked(fetchPanelContext).mockReset().mockResolvedValue({
            status: 'not-connected',
            currentTeamId: null,
            projects: [],
        })
        initKeaTests()
        logic = extensionAuthLogic()
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()
    })

    test('opens no sign-in window without a click', () => {
        expect(fetchPanelContext).toHaveBeenCalledWith('https://eu.posthog.com')
        expect(connect).not.toHaveBeenCalled()
    })

    test('loads the project after a sign-in', async () => {
        vi.mocked(connect).mockResolvedValue({ status: 'signed-in' })

        await expectLogic(logic, () => logic.actions.authenticate()).toFinishAllListeners()

        expect(logic.values).toMatchObject({ authenticating: false, failure: null })
        expect(fetchPanelContext).toHaveBeenCalledTimes(2)
        expect(toolbarPosthogJS.capture).toHaveBeenCalledWith('toolbar extension authenticated', {
            status: 'success',
            interactive: true,
            error: undefined,
        })
    })

    test('keeps the panel as it is when a sign-in fails, until the person goes on', async () => {
        vi.mocked(connect).mockResolvedValue({ status: 'failed', reason: 'no-access' })

        await expectLogic(logic, () => logic.actions.authenticate()).toFinishAllListeners()

        expect(logic.values).toMatchObject({ authenticating: false, failure: 'no-access' })
        expect(fetchPanelContext).toHaveBeenCalledTimes(1)
        expect(toolbarPosthogJS.capture).toHaveBeenCalledWith(
            'toolbar extension authenticated',
            expect.objectContaining({ status: 'error', error: 'no-access' })
        )

        logic.actions.setUiHost('https://us.posthog.com')
        expect(logic.values.failure).toBeNull()
    })

    test('shows no failure of a sign-in to a host the person left', async () => {
        let answer: (response: SignInResponse) => void = () => undefined
        vi.mocked(connect).mockImplementation(async () => await new Promise((resolve) => (answer = resolve)))
        logic.actions.authenticate()
        logic.actions.setUiHost('https://us.posthog.com')

        answer({ status: 'failed', reason: 'cancelled' })
        await expectLogic(logic).toFinishAllListeners()

        expect(logic.values).toMatchObject({ authenticating: false, failure: null })
    })
})
