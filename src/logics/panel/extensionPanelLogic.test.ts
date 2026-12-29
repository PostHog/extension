import { expectLogic } from 'kea-test-utils'

import { fetchPanelContext, selectProject } from '~/browser/backgroundClient'
import type { PanelContextResponse } from '~/messaging/backgroundMessages'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { initKeaTests } from '~/test/initKeaTests'

import { extensionPanelLogic } from './extensionPanelLogic'

vi.mock('~/browser/backgroundClient', () => ({ fetchPanelContext: vi.fn(), selectProject: vi.fn() }))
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
    projects: [
        { teamId: 1, name: 'Site 1' },
        { teamId: 2, name: null },
    ],
})

describe('extensionPanelLogic', () => {
    let logic: ReturnType<typeof extensionPanelLogic.build>

    beforeEach(async () => {
        initKeaTests()
        vi.mocked(fetchPanelContext).mockReset().mockResolvedValue(connectedTo(1))
        vi.mocked(selectProject).mockReset().mockResolvedValue(undefined)
        vi.spyOn(toolbarPosthogJS, 'capture').mockImplementation(() => undefined)
        vi.spyOn(toolbarPosthogJS, 'identify').mockImplementation(() => undefined)

        logic = extensionPanelLogic()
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
        expect(toolbarPosthogJS.capture).toHaveBeenCalledWith('toolbar extension project switched')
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

    it('shows an error when the background script does not answer', async () => {
        vi.mocked(fetchPanelContext).mockRejectedValue(new Error('The extension did not answer'))

        await expectLogic(logic, () => logic.actions.retry()).toFinishAllListeners()

        expect(logic.values.panelState).toEqual({ kind: 'error' })
    })
})
