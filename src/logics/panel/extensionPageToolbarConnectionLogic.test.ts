import { expectLogic } from 'kea-test-utils'

import { bindTab, fetchPanelContext } from '~/browser/backgroundClient'
import { connectToPageToolbar } from '~/browser/extensionBrowser'
import type { PanelContextResponse } from '~/messaging/backgroundMessages'
import type { PageToolbarState } from '~/messaging/pageToolbarBridge'
import { toolbarPosthogJS } from '~/shared/toolbarPosthogJS'
import { initKeaTests } from '~/test/initKeaTests'

import { extensionPageToolbarConnectionLogic } from './extensionPageToolbarConnectionLogic'
import { extensionPanelLogic } from './extensionPanelLogic'

vi.mock('~/browser/backgroundClient', () => ({ bindTab: vi.fn(async () => undefined), fetchPanelContext: vi.fn() }))
vi.mock('~/browser/extensionBrowser', () => ({
    connectToPageToolbar: vi.fn(() => ({
        postMessage: vi.fn(),
        disconnect: vi.fn(),
        onMessage: { addListener: vi.fn() },
        onDisconnect: { addListener: vi.fn() },
    })),
    ensureContentScript: vi.fn(async () => undefined),
    getActiveTab: vi.fn(async () => ({ id: 5, url: 'https://example.com/' })),
    getStoredUiHost: vi.fn(async () => 'https://us.posthog.com'),
    hasHostPermission: vi.fn(async () => true),
    injectPageAgent: vi.fn(async () => undefined),
    onActiveTabChange: vi.fn(() => () => undefined),
    setStoredUiHost: vi.fn(async () => undefined),
}))

const connectedTo = (teamId: number): PanelContextResponse => ({
    status: 'connected',
    context: {
        distinctId: null,
        project: { teamId, projectId: teamId, name: `Site ${teamId}` },
        authorizedUrls: ['https://example.com'],
        dataAttributes: [],
        entitlements: {},
    },
    currentTeamId: teamId,
    projects: [],
})

describe('extensionPageToolbarConnectionLogic', () => {
    beforeEach(async () => {
        initKeaTests()
        vi.spyOn(toolbarPosthogJS, 'capture').mockImplementation(() => undefined)
        vi.mocked(fetchPanelContext).mockResolvedValue(connectedTo(1))
        extensionPanelLogic.mount()
        await expectLogic(extensionPanelLogic).toFinishAllListeners()

        extensionPageToolbarConnectionLogic.mount()
        await expectLogic(extensionPageToolbarConnectionLogic).toFinishAllListeners()
        vi.mocked(bindTab).mockClear()
        vi.mocked(connectToPageToolbar).mockClear()
    })

    const refresh = async (): Promise<void> => {
        await expectLogic(extensionPanelLogic, () =>
            extensionPanelLogic.actions.loadPanelContext()
        ).toFinishAllListeners()
        await expectLogic(extensionPageToolbarConnectionLogic).toFinishAllListeners()
    }

    test('moves the page tools to the project that was picked in another window', async () => {
        vi.mocked(fetchPanelContext).mockResolvedValue(connectedTo(2))

        await refresh()

        expect(bindTab).toHaveBeenCalledTimes(1)
        expect(bindTab).toHaveBeenCalledWith(
            expect.objectContaining({ tabId: 5, project: { teamId: 2, projectId: 2 } })
        )
        const port = vi.mocked(connectToPageToolbar).mock.results[0].value
        expect(port.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'start',
                session: expect.objectContaining({ project: { teamId: 2, projectId: 2 } }),
            })
        )
    })

    test('keeps what the page tools sent when only the URL changes, because they send it once', async () => {
        const state = { mode: 'flags' } as PageToolbarState
        extensionPageToolbarConnectionLogic.actions.receiveState(state)

        await expectLogic(extensionPageToolbarConnectionLogic, () =>
            extensionPanelLogic.actions.setTab(5, 'https://example.com/pricing')
        ).toFinishAllListeners()

        expect(extensionPageToolbarConnectionLogic.values.pageToolbarState).toEqual(state)
    })

    test('turns the picked tool on again when the page loads twice in a row', async () => {
        extensionPageToolbarConnectionLogic.actions.setMode('flags')
        extensionPageToolbarConnectionLogic.actions.receiveState({ mode: 'none' } as PageToolbarState)

        await expectLogic(extensionPageToolbarConnectionLogic, () =>
            extensionPageToolbarConnectionLogic.actions.connectPage()
        ).toFinishAllListeners()

        const port = vi.mocked(connectToPageToolbar).mock.results.at(-1)?.value
        expect(port.postMessage).toHaveBeenCalledWith({
            tool: 'session',
            command: { type: 'set-mode', mode: 'flags' },
        })
    })

    test('keeps the connection when the project stays the same', async () => {
        await refresh()

        expect(connectToPageToolbar).not.toHaveBeenCalled()
    })
})
