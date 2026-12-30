import { expectLogic } from 'kea-test-utils'

import { disconnectProject, fetchPanelContext, selectProject } from '~/browser/backgroundClient'
import { hasHostPermission } from '~/browser/extensionBrowser'
import { announceSessionEnd } from '~/browser/sessionEnd'
import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { internalPosthog } from '~/lib/internalPosthog'
import type { PanelContextResponse } from '~/messaging/backgroundMessages'
import { initKeaTests } from '~/test/initKeaTests'

import { panelLogic } from './panelLogic'

vi.mock('~/browser/backgroundClient', () => ({
    disconnectProject: vi.fn(async () => undefined),
    fetchPanelContext: vi.fn(),
    selectProject: vi.fn(),
}))
vi.mock('~/browser/extensionBrowser', () => ({
    getActiveTab: vi.fn(async () => ({ id: 1, url: 'https://example.com/' })),
    getStoredUiHost: vi.fn(async () => 'https://us.posthog.com'),
    hasHostPermission: vi.fn(async () => true),
    onActiveTabChange: vi.fn(() => () => undefined),
    openTab: vi.fn(async () => undefined),
    requestHostPermission: vi.fn(async () => true),
    setStoredUiHost: vi.fn(async () => undefined),
}))

const connectedTo = (teamId: number): PanelContextResponse => ({
    status: 'connected',
    context: {
        distinctId: 'user-distinct-id',
        project: { teamId, projectId: teamId, name: `Site ${teamId}` },
        authorizedUrls: ['https://example.com'],
        dataAttributes: ['data-test'],
        entitlements: { toolbar_heatmaps: true },
    },
    currentTeamId: teamId,
    projects: [
        { teamId: 1, name: 'Site 1' },
        { teamId: 2, name: null },
    ],
})

describe('panelLogic', () => {
    let logic: ReturnType<typeof panelLogic.build>

    beforeEach(async () => {
        initKeaTests()
        vi.mocked(fetchPanelContext).mockReset().mockResolvedValue(connectedTo(1))
        vi.mocked(selectProject).mockReset().mockResolvedValue(undefined)
        vi.spyOn(internalPosthog, 'capture').mockImplementation(() => undefined)
        vi.spyOn(internalPosthog, 'identify').mockImplementation(() => undefined)

        logic = panelLogic()
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()
    })

    afterEach(() => {
        logic.unmount()
        vi.restoreAllMocks()
    })

    it('gets everything about the project from one request', () => {
        expect(fetchPanelContext).toHaveBeenCalledTimes(1)
        expect(logic.values).toMatchObject({
            panelState: { kind: 'ready' },
            project: { teamId: 1, projectId: 1 },
            projectName: 'Site 1',
            dataAttributes: ['data-test'],
            entitlements: { toolbar_heatmaps: true },
        })
    })

    it('asks only once when the tab changes right after the panel opened', async () => {
        await expectLogic(logic, () => logic.actions.setTab(2, 'https://example.com/pricing')).toFinishAllListeners()

        expect(fetchPanelContext).toHaveBeenCalledTimes(1)
    })

    it('switches to another connected project', async () => {
        vi.mocked(fetchPanelContext).mockResolvedValue(connectedTo(2))

        await expectLogic(logic, () => logic.actions.switchProject(2)).toFinishAllListeners()

        expect(selectProject).toHaveBeenCalledWith({ uiHost: 'https://us.posthog.com', teamId: 2 })
        expect(logic.values.project?.teamId).toBe(2)
        expect(internalPosthog.capture).toHaveBeenCalledWith(ANALYTICS_EVENTS.PROJECT_SWITCHED)
    })

    it('ignores an answer about the previous project that arrives late', async () => {
        let answerLate: (response: PanelContextResponse) => void = () => undefined
        vi.mocked(fetchPanelContext)
            .mockImplementationOnce(async () => await new Promise((resolve) => (answerLate = resolve)))
            .mockResolvedValue(connectedTo(2))
        logic.actions.loadPanelContext()

        await expectLogic(logic, () => logic.actions.switchProject(2)).toDispatchActions(['loadPanelContextSuccess'])
        answerLate(connectedTo(1))
        await expectLogic(logic).toFinishAllListeners()

        expect(logic.values.project?.teamId).toBe(2)
    })

    it('ignores a late answer while the panel still tells the background about the new project', async () => {
        let answerLate: (response: PanelContextResponse) => void = () => undefined
        let selected: () => void = () => undefined
        vi.mocked(fetchPanelContext).mockImplementationOnce(
            async () => await new Promise((resolve) => (answerLate = resolve))
        )
        vi.mocked(selectProject).mockImplementationOnce(
            async () => await new Promise((resolve) => (selected = resolve))
        )
        logic.actions.loadPanelContext()
        logic.actions.switchProject(2)

        answerLate(connectedTo(1))
        await vi.waitFor(() => expect(logic.values.panelContextLoading).toBe(false))

        expect(logic.values.project).toBeNull()

        selected()
    })

    it('ignores a late answer about the previous host when the new one has no access yet', async () => {
        let answerLate: (response: PanelContextResponse) => void = () => undefined
        vi.mocked(fetchPanelContext).mockImplementationOnce(
            async () => await new Promise((resolve) => (answerLate = resolve))
        )
        vi.mocked(hasHostPermission).mockResolvedValueOnce(false)
        logic.actions.loadPanelContext()
        logic.actions.setUiHost('https://posthog.example.com')

        answerLate(connectedTo(1))
        await expectLogic(logic).toFinishAllListeners()

        expect(logic.values.project).toBeNull()
    })

    it('ignores a late permission of the previous host', async () => {
        let answerLate: (granted: boolean) => void = () => undefined
        vi.mocked(hasHostPermission)
            .mockImplementationOnce(async () => await new Promise((resolve) => (answerLate = resolve)))
            .mockResolvedValueOnce(false)
        logic.actions.setUiHost('https://eu.posthog.com')
        await expectLogic(logic, () => logic.actions.setUiHost('https://posthog.example.com')).toDispatchActions([
            'setHostPermission',
        ])

        answerLate(true)
        await expectLogic(logic).toFinishAllListeners()

        expect(logic.values.panelState).toEqual({ kind: 'host-permission-needed' })
    })

    it('asks to connect again after the person disconnects the project', async () => {
        vi.mocked(fetchPanelContext).mockResolvedValue({ status: 'not-connected', currentTeamId: null, projects: [] })

        await expectLogic(logic, () => logic.actions.disconnectProject(1)).toFinishAllListeners()

        expect(disconnectProject).toHaveBeenCalledWith({ uiHost: 'https://us.posthog.com', teamId: 1 })
        expect(logic.values.panelState).toEqual({ kind: 'not-connected' })
    })

    it('asks to connect again when PostHog refuses the session of the project it shows', async () => {
        const { uiHost } = logic.values
        vi.mocked(fetchPanelContext).mockClear()
        vi.mocked(fetchPanelContext).mockResolvedValue({ status: 'not-connected', currentTeamId: null, projects: [] })

        announceSessionEnd({ uiHost, teamId: 2 })
        announceSessionEnd({ uiHost, teamId: 1 })

        await vi.waitFor(() => expect(logic.values.panelState).toEqual({ kind: 'not-connected' }))
        expect(fetchPanelContext).toHaveBeenCalledTimes(1)
    })

    it('shows an error when the background script does not answer', async () => {
        vi.mocked(fetchPanelContext).mockRejectedValue(new Error('The extension did not answer'))

        await expectLogic(logic, () => logic.actions.retry()).toFinishAllListeners()

        expect(logic.values.panelState).toEqual({ kind: 'error' })
    })
})
