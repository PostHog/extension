import { installFakeExtension } from '~/test/fakeExtension'

import { CLIENT_ID } from './oauth'
import { StoredSession, getSession, replaceSession, saveSession } from './sessionStore'

const FIRST = { uiHost: 'https://us.posthog.com', teamId: 1 }
const SECOND = { uiHost: 'https://us.posthog.com', teamId: 2 }

const session = (accessToken: string): StoredSession => ({
    clientId: CLIENT_ID,
    accessToken,
    refreshToken: null,
    expiresAt: null,
})

describe('sessionStore', () => {
    test('keeps both sessions when they are saved at once', async () => {
        await Promise.all([saveSession(FIRST, session('first')), saveSession(SECOND, session('second'))])

        await expect(getSession(FIRST)).resolves.toEqual(session('first'))
        await expect(getSession(SECOND)).resolves.toEqual(session('second'))
    })

    test('does not let a slow request undo a newer sign-in', async () => {
        await saveSession(FIRST, session('newer'))

        await replaceSession(FIRST, 'older', null)

        await expect(getSession(FIRST)).resolves.toEqual(session('newer'))
    })

    test('treats the tokens of another OAuth client as signed out, and removes them on the next write', async () => {
        const { storage } = installFakeExtension()
        await storage.local.set({
            posthogToolbarTokens: { 'https://us.posthog.com|1': { ...session('other'), clientId: 'other-client' } },
        })

        await expect(getSession(FIRST)).resolves.toBeNull()
        await saveSession(SECOND, session('second'))

        expect(storage.local.contents.posthogToolbarTokens).toEqual({ 'https://us.posthog.com|2': session('second') })
    })
})
