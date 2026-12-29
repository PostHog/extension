import { isSignedIn, sendApiRequest } from './backgroundClient'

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

        const response = expect(sendApiRequest({ method, path: '/api/' })).rejects.toThrow(error)
        await vi.runAllTimersAsync()

        await response
    })

    test('gives up when the background page never answers', async () => {
        sendMessage.mockRejectedValue(LOST)

        const signedIn = expect(isSignedIn(KEY)).rejects.toThrow(LOST)
        await vi.runAllTimersAsync()

        await signedIn
    })
})
