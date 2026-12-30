import type { Mock } from 'vitest'

import type { ExtensionPort } from '~/browser/extensionApi'
import { onPageToolbarConnect } from '~/browser/extensionBrowser'
import { toolbarConfigLogic } from '~/lib/toolbarConfigLogic'
import { initKeaTests } from '~/test/initKeaTests'
import { actionsLogic } from '~/tools/actions/page/actionsLogic'
import type { ActionType } from '~/types'

import { PageToolbarHost } from './pageToolbarHost'

vi.mock('~/browser/extensionBrowser', () => ({
    extensionFileUrl: (path: string) => path,
    onPageToolbarConnect: vi.fn(),
}))

vi.mock('~/messaging/pagePosthogBridge', () => ({
    onPagePosthogAppeared: () => undefined,
    requestPageAnalytics: async () => null,
}))

const ACTION = { id: 4, name: 'Clicked sign up' } as ActionType

interface FakePanel {
    start: (teamId: number) => Promise<void>
    postMessage: Mock
}

function connectPanel(): FakePanel {
    let receive: (message: unknown) => void = () => undefined
    const postMessage = vi.fn()
    const port = {
        postMessage,
        onMessage: { addListener: (listener: typeof receive) => (receive = listener) },
        onDisconnect: { addListener: () => undefined },
    } as unknown as ExtensionPort
    vi.mocked(onPageToolbarConnect).mock.calls[0][0](port)

    const start = async (teamId: number): Promise<void> => {
        postMessage.mockClear()
        receive({
            type: 'start',
            session: { uiHost: 'https://us.posthog.com', project: { teamId, projectId: teamId }, dataAttributes: [] },
            href: 'https://example.com/',
        })
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'state' })))
    }

    return { start, postMessage }
}

beforeEach(() => {
    initKeaTests()
    vi.mocked(onPageToolbarConnect).mockClear()
    global.fetch = vi.fn(async () => Response.json({ results: [] }))
    const shadowRoot = document.createElement('div').attachShadow({ mode: 'open' })
    new PageToolbarHost(shadowRoot, initKeaTests).listen()
})

test.each([
    ['keep their data in the same project', 1, [ACTION]],
    ['drop the data of the previous project', 2, []],
])('the page tools %s', async (_, teamId, actions) => {
    const { start } = connectPanel()
    await start(1)
    actionsLogic.actions.updateAction({ action: ACTION })

    await start(teamId)

    expect(actionsLogic.values.allActions).toEqual(actions)
    expect(toolbarConfigLogic.values.project).toEqual({ teamId, projectId: teamId })
})

test('a panel still gets updates when an earlier one closed without the page hearing of it', async () => {
    const earlier = connectPanel()
    await earlier.start(1)
    const panel = connectPanel()
    await panel.start(1)
    earlier.postMessage.mockImplementation(() => {
        throw new Error('Attempt to postMessage on disconnected port')
    })

    actionsLogic.actions.updateAction({ action: ACTION })

    await vi.waitFor(() => expect(panel.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'patch' })))
})

test('a panel gets the state when the start before it was for a panel that has closed', async () => {
    const earlier = connectPanel()
    earlier.postMessage.mockImplementation(() => {
        throw new Error('Attempt to postMessage on disconnected port')
    })
    const panel = connectPanel()

    void earlier.start(1).catch(() => undefined)
    await panel.start(1)

    expect(panel.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'state' }))
})
