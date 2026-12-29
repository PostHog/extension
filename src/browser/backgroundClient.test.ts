import { CONNECT_MESSAGE } from '~/messaging/backgroundMessages'

import { connect, fetchPanelContext, sendApiRequest } from './backgroundClient'

const sendMessage = vi.hoisted(() => vi.fn())

vi.mock('./extensionApi', () => ({ extensionBrowser: { runtime: { sendMessage } } }))

const LOST = new Error('Could not establish connection. Receiving end does not exist.')
const UI_HOST = 'https://us.posthog.com'

describe('backgroundClient', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        sendMessage.mockReset()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    test('sends a message again when the background page was stopping', async () => {
        sendMessage.mockRejectedValueOnce(LOST).mockResolvedValueOnce({ status: 'not-connected' })

        const context = fetchPanelContext(UI_HOST)
        await vi.runAllTimersAsync()

        await expect(context).resolves.toEqual({ status: 'not-connected' })
    })

    test.each([
        ['a lost request that changes data', LOST, 'POST'],
        ['a request that failed for another reason', new Error('The extension did not answer'), 'GET'],
    ])('does not repeat %s', async (_, error, method) => {
        sendMessage.mockRejectedValueOnce(error).mockResolvedValue({ kind: 'network-error' })

        await Promise.all([
            expect(sendApiRequest({ method, path: '/api/' })).rejects.toThrow(error),
            vi.runAllTimersAsync(),
        ])
    })

    test('starts a stopped background page before a sign-in, and asks to sign in once', async () => {
        sendMessage.mockRejectedValueOnce(LOST).mockResolvedValueOnce(true).mockRejectedValueOnce(LOST)

        await Promise.all([expect(connect(UI_HOST)).rejects.toThrow(LOST), vi.runAllTimersAsync()])

        expect(sendMessage.mock.calls.filter(([message]) => message.type === CONNECT_MESSAGE)).toHaveLength(1)
    })

    test('gives up when the background page never answers', async () => {
        sendMessage.mockRejectedValue(LOST)

        await Promise.all([expect(fetchPanelContext(UI_HOST)).rejects.toThrow(LOST), vi.runAllTimersAsync()])
    })
})
