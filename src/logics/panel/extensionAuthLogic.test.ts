import { expectLogic } from 'kea-test-utils'

import { isSignedIn, signIn, signOut } from '~/browser/backgroundClient'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { initKeaTests } from '~/test/initKeaTests'
import type { SessionUser } from '~/types'

import { extensionAuthLogic } from './extensionAuthLogic'
import { extensionPanelLogic } from './extensionPanelLogic'

vi.mock('~/browser/backgroundClient', () => ({ isSignedIn: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('~/browser/extensionBrowser', () => ({
    getActiveTab: vi.fn(async () => null),
    getStoredUiHost: vi.fn(async () => 'https://eu.posthog.com'),
    hasHostPermission: vi.fn(async () => false),
    onActiveTabChange: vi.fn(() => () => undefined),
    setStoredUiHost: vi.fn(async () => undefined),
}))

const KEY = { uiHost: 'https://eu.posthog.com', teamId: 2 }

const userIn = (teamId: number): SessionUser =>
    ({
        distinct_id: 'user',
        organization: { id: 'organization' },
        team: { id: teamId, project_id: 1 },
    }) as unknown as SessionUser

describe('extensionAuthLogic', () => {
    let logic: ReturnType<typeof extensionAuthLogic.build>

    const showProject = async (teamId: number): Promise<void> => {
        extensionPanelLogic.actions.loadSessionUserSuccess({ status: 'signed-in', user: userIn(teamId) })
        await expectLogic(logic).toFinishAllListeners()
    }

    beforeEach(async () => {
        vi.spyOn(toolbarPosthogJS, 'capture').mockImplementation(() => undefined)
        vi.spyOn(toolbarPosthogJS, 'identify').mockImplementation(() => undefined)
        global.fetch = vi.fn(async () => Response.json({}))
        vi.mocked(isSignedIn).mockResolvedValue(false)
        vi.mocked(signOut).mockResolvedValue(undefined)
        initKeaTests()
        logic = extensionAuthLogic()
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()
    })

    test('looks for a session without opening a sign-in window', async () => {
        await showProject(2)

        expect(isSignedIn).toHaveBeenCalledWith(KEY)
        expect(signIn).not.toHaveBeenCalled()
        expect(logic.values.authStatus).toBe('signed-out')
    })

    test.each([
        [{ status: 'signed-in' as const }, 'authenticated', null, 'success'],
        [{ status: 'failed' as const, reason: 'not-one-project' as const }, 'failed', 'not-one-project', 'error'],
    ])('shows the outcome of a click: %j', async (outcome, authStatus, failure, status) => {
        vi.mocked(signIn).mockResolvedValue(outcome)
        await showProject(2)

        await expectLogic(logic, () => logic.actions.authenticate(true)).toFinishAllListeners()

        expect(logic.values).toMatchObject({ authStatus, failure })
        expect(toolbarPosthogJS.capture).toHaveBeenCalledWith(
            'toolbar extension authenticated',
            expect.objectContaining({ status, interactive: true })
        )
    })

    test('forgets the session when PostHog refuses it', async () => {
        vi.mocked(isSignedIn).mockResolvedValue(true)
        await showProject(2)

        await expectLogic(logic, () => logic.actions.sessionExpired()).toFinishAllListeners()

        expect(signOut).toHaveBeenCalledWith(KEY)
        expect(logic.values.authStatus).toBe('signed-out')
    })

    test('does not keep the session of the previous project', async () => {
        vi.mocked(isSignedIn).mockImplementation(async ({ teamId }) => teamId === 2)
        await showProject(2)
        expect(logic.values.authStatus).toBe('authenticated')

        await showProject(3)

        expect(logic.values.authStatus).toBe('signed-out')
    })
})
