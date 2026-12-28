import type { MessageSender } from '~/browser/extensionApi'
import {
    API_REQUEST_MESSAGE,
    BIND_TAB_MESSAGE,
    SESSION_STATUS_MESSAGE,
    SIGN_IN_MESSAGE,
    SIGN_OUT_MESSAGE,
} from '~/messaging/backgroundMessages'

import { handleMessage } from './messageHandler'
import { CLIENT_ID } from './oauth'
import { saveSession } from './sessionStore'

const KEY = { uiHost: 'https://us.posthog.com', teamId: 2 }
const PANEL: MessageSender = { id: 'extension-id', url: 'chrome-extension://extension-id/panel.html' }
const PAGE: MessageSender = { id: 'extension-id', url: 'https://example.com/pricing', frameId: 0, tab: { id: 5 } }

const apiRequest = { type: API_REQUEST_MESSAGE, request: { method: 'GET', path: '/api/projects/1/actions/' } }
const bindTab = {
    type: BIND_TAB_MESSAGE,
    binding: { tabId: 5, origin: 'https://example.com', uiHost: KEY.uiHost, project: { teamId: 2, projectId: 1 } },
}

describe('handleMessage', () => {
    beforeEach(async () => {
        global.fetch = vi.fn(async () => Response.json({ results: [] }))
        await saveSession(KEY, {
            clientId: CLIENT_ID,
            accessToken: 'secret-access',
            refreshToken: 'secret-refresh',
            expiresAt: null,
        })
    })

    test('lets a page request the API after the panel bound its tab', async () => {
        await handleMessage(bindTab, PANEL)

        await expect(handleMessage(apiRequest, PAGE)).resolves.toMatchObject({ kind: 'response', status: 200 })
    })

    test('tells the panel whether a project is signed in, without the tokens', async () => {
        await expect(handleMessage({ type: SESSION_STATUS_MESSAGE, key: KEY }, PANEL)).resolves.toEqual({
            signedIn: true,
        })

        await handleMessage({ type: SIGN_OUT_MESSAGE, key: KEY }, PANEL)

        await expect(handleMessage({ type: SESSION_STATUS_MESSAGE, key: KEY }, PANEL)).resolves.toEqual({
            signedIn: false,
        })
    })

    test.each([
        { type: SESSION_STATUS_MESSAGE, key: KEY },
        { type: SIGN_IN_MESSAGE, key: KEY },
        { type: SIGN_OUT_MESSAGE, key: KEY },
        bindTab,
    ])('ignores $type from a page', (message) => {
        expect(handleMessage(message, PAGE)).toBeUndefined()
    })

    test.each<[string, MessageSender]>([
        ['the panel', PANEL],
        ['another extension', { ...PAGE, id: 'other-extension' }],
        ['a frame inside a page', { ...PAGE, frameId: 3 }],
        ['a sender without a tab', { ...PAGE, tab: undefined }],
        ['a page that is not a website', { ...PAGE, url: 'file:///tmp/page.html' }],
    ])('ignores an API request from %s', (_, sender) => {
        expect(handleMessage(apiRequest, sender)).toBeUndefined()
    })

    test.each<[string, unknown, MessageSender]>([
        ['a message that is not an object', 'sign-in', PANEL],
        ['an unknown type', { type: 'other', key: KEY }, PANEL],
        ['a host with a path', { type: SIGN_IN_MESSAGE, key: { ...KEY, uiHost: 'https://us.posthog.com/x' } }, PANEL],
        ['a host that is not a website', { type: SIGN_IN_MESSAGE, key: { ...KEY, uiHost: 'javascript:1' } }, PANEL],
        ['a project that is not a number', { type: SIGN_IN_MESSAGE, key: { ...KEY, teamId: '2' } }, PANEL],
        ['a tab without a project', { ...bindTab, binding: { ...bindTab.binding, project: null } }, PANEL],
        ['a request without a path', { ...apiRequest, request: { method: 'GET' } }, PAGE],
        [
            'a request with an unknown body',
            { ...apiRequest, request: { ...apiRequest.request, body: { kind: 'x' } } },
            PAGE,
        ],
    ])('ignores %s', (_, message, sender) => {
        expect(handleMessage(message, sender)).toBeUndefined()
    })
})
