import type { FakeExtension } from '~/test/fakeExtension'

import { CLIENT_ID } from './oauth'
import type { StoredSession } from './sessionStore'

export function testSession(overrides: Partial<StoredSession> = {}): StoredSession {
    return { clientId: CLIENT_ID, accessToken: 'access', refreshToken: 'refresh', expiresAt: null, ...overrides }
}

/** Where PostHog redirects after the person approves the request. */
export function approvedRedirect({ identity }: FakeExtension, authorizeUrl: string): string {
    const state = new URL(authorizeUrl).searchParams.get('state')
    return `${identity.getRedirectURL()}?code=the-code&state=${state}`
}
