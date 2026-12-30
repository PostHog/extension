import type { ExtensionPort } from '~/browser/extensionApi'
import { onPageToolbarConnect } from '~/browser/extensionBrowser'
import { actionsLogic } from '~/shared/actions/actionsLogic'
import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'
import { initKeaTests } from '~/test/initKeaTests'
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

/** A panel, which can start the page tools. */
function connectPanel(): (teamId: number) => Promise<void> {
    let receive: (message: unknown) => void = () => undefined
    const postMessage = vi.fn()
    const port = {
        postMessage,
        onMessage: { addListener: (listener: typeof receive) => (receive = listener) },
        onDisconnect: { addListener: () => undefined },
    } as unknown as ExtensionPort
    vi.mocked(onPageToolbarConnect).mock.calls[0][0](port)

    return async (teamId) => {
        postMessage.mockClear()
        receive({
            type: 'start',
            session: { uiHost: 'https://us.posthog.com', project: { teamId, projectId: teamId }, dataAttributes: [] },
            href: 'https://example.com/',
        })
        await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'state' })))
    }
}

test.each([
    ['keep their data in the same project', 1, [ACTION]],
    ['drop the data of the previous project', 2, []],
])('the page tools %s', async (_, teamId, actions) => {
    initKeaTests()
    vi.mocked(onPageToolbarConnect).mockClear()
    global.fetch = vi.fn(async () => Response.json({ results: [] }))
    const shadowRoot = document.createElement('div').attachShadow({ mode: 'open' })
    new PageToolbarHost(shadowRoot, initKeaTests).listen()
    const start = connectPanel()
    await start(1)
    actionsLogic.actions.updateAction({ action: ACTION })

    await start(teamId)

    expect(actionsLogic.values.allActions).toEqual(actions)
    expect(toolbarConfigLogic.values.project).toEqual({ teamId, projectId: teamId })
})
