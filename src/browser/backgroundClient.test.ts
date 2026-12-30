import { SIGN_IN_MESSAGE } from '~/messaging/backgroundMessages'

import { isSignedIn, sendApiRequest, signIn } from './backgroundClient'

const sendMessage = vi.hoisted(() => vi.fn())

vi.mock('./extensionApi', () => ({ extensionBrowser: { runtime: { sendMessage } } }))

const LOST = new Error('Could not establish connection. Receiving end does not exist.')
const KEY = { uiHost: 'https://us.posthog.com', teamId: 1 }

describe('backgroundClient', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        sendMessage.mockReset()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    test('sends a message again when the background page was stopping', async () => {
        sendMessage.mockRejectedValueOnce(LOST).mockResolvedValueOnce({ signedIn: true })

        const signedIn = isSignedIn(KEY)
        await vi.runAllTimersAsync()

        await expect(signedIn).resolves.toBe(true)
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
        sendMessage.mockRejectedValueOnce(LOST).mockResolvedValueOnce({ signedIn: false }).mockRejectedValueOnce(LOST)

        await Promise.all([expect(signIn(KEY)).rejects.toThrow(LOST), vi.runAllTimersAsync()])

        expect(sendMessage.mock.calls.filter(([message]) => message.type === SIGN_IN_MESSAGE)).toHaveLength(1)
    })

    test('gives up when the background page never answers', async () => {
        sendMessage.mockRejectedValue(LOST)

        await Promise.all([expect(isSignedIn(KEY)).rejects.toThrow(LOST), vi.runAllTimersAsync()])
    })
})
