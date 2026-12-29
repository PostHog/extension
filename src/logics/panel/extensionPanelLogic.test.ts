import { expectLogic } from 'kea-test-utils'
import type { MockInstance } from 'vitest'

import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { initKeaTests } from '~/test/initKeaTests'

import { extensionPanelLogic } from './extensionPanelLogic'

vi.mock('~/browser/extensionBrowser', () => ({
    getActiveTab: vi.fn(async () => ({ id: 1, url: 'https://example.com/' })),
    getStoredUiHost: vi.fn(async () => 'https://us.posthog.com'),
    hasHostPermission: vi.fn(async () => true),
    onActiveTabChange: vi.fn(() => () => undefined),
    openTab: vi.fn(async () => undefined),
    requestHostPermission: vi.fn(async () => true),
    setStoredUiHost: vi.fn(async () => undefined),
}))

const UI_HOST = 'https://us.posthog.com'
const APP_PAGE = '<!doctype html><title>PostHog</title>'

// What the app does with `GET /project/<id>`. It answers a switch it allows and a switch it refuses alike, with its
// HTML page and a 200, and an expired session follows a redirect to the login page, which also answers with a 200.
type SwitchOutcome = 'switches' | 'refuses' | 'signs out' | 'fails' | 'network error'

describe('extensionPanelLogic', () => {
    let logic: ReturnType<typeof extensionPanelLogic.build>
    let capture: MockInstance
    let currentTeamId: number
    let signedIn: boolean
    let switchOutcome: SwitchOutcome

    function answerSwitch(teamId: number): Response {
        switch (switchOutcome) {
            case 'switches':
                currentTeamId = teamId
                return new Response(APP_PAGE)
            case 'refuses':
                return new Response(APP_PAGE)
            case 'signs out':
                signedIn = false
                return new Response(APP_PAGE)
            case 'fails':
                return new Response(null, { status: 500 })
            case 'network error':
                throw new TypeError('Failed to fetch')
        }
    }

    function answer({ origin, pathname }: URL): Response {
        expect(origin).toBe(UI_HOST)

        const switchedTeamId = pathname.match(/^\/project\/(\d+)$/)?.[1]
        if (switchedTeamId) {
            return answerSwitch(Number(switchedTeamId))
        }

        if (pathname === '/api/users/@me/') {
            return signedIn
                ? Response.json({
                      distinct_id: 'user-distinct-id',
                      organization: { id: 'organization-id' },
                      team: { id: currentTeamId, project_id: currentTeamId },
                  })
                : Response.json({ detail: 'Authentication credentials were not provided.' }, { status: 401 })
        }

        if (pathname === '/api/user/toolbar_entitlements') {
            return Response.json({ entitlements: {} })
        }

        if (/^\/api\/organizations\/organization-id\/projects\/\d+\/$/.test(pathname)) {
            return Response.json({ app_urls: ['https://example.com'] })
        }

        return new Response(null, { status: 404 })
    }

    beforeEach(async () => {
        initKeaTests()
        currentTeamId = 1
        signedIn = true
        switchOutcome = 'switches'
        global.fetch = vi.fn(async (input) => answer(new URL(String(input))))
        capture = vi.spyOn(toolbarPosthogJS, 'capture').mockImplementation(() => undefined)
        vi.spyOn(toolbarPosthogJS, 'identify').mockImplementation(() => undefined)

        logic = extensionPanelLogic()
        logic.mount()
        await expectLogic(logic)
            .toDispatchActionsInAnyOrder(['loadSessionUserSuccess', 'loadToolbarAccessSuccess'])
            .toFinishListeners()
        expect(logic.values.user?.team.id).toBe(1)
    })

    afterEach(() => {
        logic.unmount()
        vi.restoreAllMocks()
    })

    it('reports a successful switch when the session moves to the project', async () => {
        await expectLogic(logic, () => {
            logic.actions.switchProject(2)
        })
            .toDispatchActionsInAnyOrder(['switchProject', 'loadSessionUserSuccess', 'loadToolbarAccessSuccess'])
            .toFinishListeners()
            .toNotHaveDispatchedActions(['setProjectSwitchFailed'])
            .toMatchValues({ projectSwitchFailed: false, settingsNeeded: false })

        expect(logic.values.user?.team.id).toBe(2)
        expect(capture).toHaveBeenCalledWith('toolbar extension project switched')
    })

    it.each<[string, SwitchOutcome]>([
        ['the app refuses the switch', 'refuses'],
        ['the session expired', 'signs out'],
        ['the server fails', 'fails'],
        ['the network fails', 'network error'],
    ])('reports a failed switch when %s', async (_, outcome) => {
        switchOutcome = outcome

        await expectLogic(logic, () => {
            logic.actions.switchProject(2)
        })
            .toDispatchActions(['switchProject', 'setProjectSwitchFailed', 'loadSessionUserSuccess'])
            .toFinishListeners()
            .toMatchValues({ projectSwitchFailed: true, settingsNeeded: true })

        expect(logic.values.user?.team.id).not.toBe(2)
        expect(capture).not.toHaveBeenCalledWith('toolbar extension project switched')
    })

    it('clears the error when the user switches again and the switch succeeds', async () => {
        switchOutcome = 'refuses'
        await expectLogic(logic, () => {
            logic.actions.switchProject(2)
        })
            .toDispatchActions(['setProjectSwitchFailed', 'loadSessionUserSuccess'])
            .toFinishListeners()
        expect(logic.values.projectSwitchFailed).toBe(true)

        switchOutcome = 'switches'
        await expectLogic(logic, () => {
            logic.actions.switchProject(2)
        })
            .toDispatchActions(['switchProject', 'loadSessionUserSuccess'])
            .toFinishListeners()
            .toMatchValues({ projectSwitchFailed: false })

        expect(logic.values.user?.team.id).toBe(2)
    })
})
