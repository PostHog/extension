import { expectLogic } from 'kea-test-utils'

import { bindTab, fetchPanelContext } from '~/browser/backgroundClient'
import { connectToPage, readDocumentId } from '~/browser/extensionBrowser'
import { internalPosthog } from '~/lib/internalPosthog'
import type { PanelContextResponse } from '~/messaging/backgroundMessages'
import type { PageState } from '~/messaging/pageProtocol'
import { initKeaTests } from '~/test/initKeaTests'

import { pageConnectionLogic } from './pageConnectionLogic'
import { panelLogic } from './panelLogic'

vi.mock('~/browser/backgroundClient', () => ({ bindTab: vi.fn(async () => undefined), fetchPanelContext: vi.fn() }))
vi.mock('~/browser/extensionBrowser', () => ({
    connectToPage: vi.fn(() => ({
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
    readDocumentId: vi.fn(async () => 'document-1'),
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

describe('pageConnectionLogic', () => {
    beforeEach(async () => {
        initKeaTests()
        vi.spyOn(internalPosthog, 'capture').mockImplementation(() => undefined)
        vi.mocked(fetchPanelContext).mockResolvedValue(connectedTo(1))
        vi.mocked(readDocumentId).mockResolvedValue('document-1')
        panelLogic.mount()
        await expectLogic(panelLogic).toFinishAllListeners()

        pageConnectionLogic.mount()
        await expectLogic(pageConnectionLogic).toFinishAllListeners()
        vi.mocked(bindTab).mockClear()
        vi.mocked(connectToPage).mockClear()
    })

    const refresh = async (): Promise<void> => {
        await expectLogic(panelLogic, () => panelLogic.actions.loadPanelContext()).toFinishAllListeners()
        await expectLogic(pageConnectionLogic).toFinishAllListeners()
    }

    test('moves the page tools to the project that was picked in another window', async () => {
        vi.mocked(fetchPanelContext).mockResolvedValue(connectedTo(2))

        await refresh()

        expect(bindTab).toHaveBeenCalledTimes(1)
        expect(bindTab).toHaveBeenCalledWith(
            expect.objectContaining({ tabId: 5, project: { teamId: 2, projectId: 2 } })
        )
        const port = vi.mocked(connectToPage).mock.results[0].value
        expect(port.postMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'start',
                session: expect.objectContaining({ project: { teamId: 2, projectId: 2 } }),
            })
        )
    })

    test.each([
        ['connects again to another document, even one that still has its page tools', 'document-2', 1],
        ['keeps the connection when only the URL changes', 'document-1', 0],
    ])('%s', async (_, documentId, connections) => {
        vi.mocked(readDocumentId).mockResolvedValue(documentId)

        await expectLogic(pageConnectionLogic, () =>
            panelLogic.actions.setTab(5, 'https://example.com/pricing')
        ).toFinishAllListeners()

        expect(connectToPage).toHaveBeenCalledTimes(connections)
    })

    test('keeps what the page tools sent when only the URL changes, because they send it once', async () => {
        const state = { mode: 'flags' } as PageState
        pageConnectionLogic.actions.receiveState(state)

        await expectLogic(pageConnectionLogic, () =>
            panelLogic.actions.setTab(5, 'https://example.com/pricing')
        ).toFinishAllListeners()

        expect(pageConnectionLogic.values.pageState).toEqual(state)
    })

    test('turns the picked tool on again when the page loads twice in a row', async () => {
        pageConnectionLogic.actions.setMode('flags')
        pageConnectionLogic.actions.receiveState({ mode: 'none' } as PageState)

        await expectLogic(pageConnectionLogic, () => pageConnectionLogic.actions.connectPage()).toFinishAllListeners()

        const port = vi.mocked(connectToPage).mock.results.at(-1)?.value
        expect(port.postMessage).toHaveBeenCalledWith({
            tool: 'session',
            command: { type: 'set-mode', mode: 'flags' },
        })
    })

    test('connects to the next page when the tab left this one while the panel connected', async () => {
        vi.mocked(readDocumentId).mockResolvedValue(null)
        await expectLogic(pageConnectionLogic, () => pageConnectionLogic.actions.connectPage()).toFinishAllListeners()
        expect(connectToPage).not.toHaveBeenCalled()

        // The page answers only once the panel put its content script there.
        vi.mocked(readDocumentId).mockResolvedValueOnce('document-2')
        await expectLogic(pageConnectionLogic, () =>
            panelLogic.actions.setTab(5, 'https://example.com/pricing')
        ).toFinishAllListeners()

        expect(connectToPage).toHaveBeenCalledTimes(1)
    })

    test('keeps the connection when the project stays the same', async () => {
        await refresh()

        expect(connectToPage).not.toHaveBeenCalled()
    })
})
