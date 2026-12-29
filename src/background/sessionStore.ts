import { readPrivate, updatePrivate } from '~/browser/privateStorage'
import type { SessionKey } from '~/messaging/backgroundMessages'

import { CLIENT_ID } from './oauth'

export interface StoredSession {
    clientId: string
    accessToken: string
    refreshToken: string | null
    expiresAt: number | null
}

// pinned: extension storage key, renaming it signs every project out of the toolbar
const TOKENS_STORAGE_KEY = 'posthogToolbarTokens'

export function sessionId({ uiHost, teamId }: SessionKey): string {
    return `${hostPrefix(uiHost)}${teamId}`
}

const hostPrefix = (uiHost: string): string => `${uiHost}|`

const asRecord = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

async function readAll(): Promise<Record<string, unknown>> {
    return asRecord(await readPrivate(TOKENS_STORAGE_KEY))
}

/** Tokens that another OAuth client issued can't be refreshed with this one, so they count as signed out. */
function asStoredSession(value: unknown): StoredSession | null {
    const session = value as Partial<StoredSession> | null | undefined
    if (typeof session?.accessToken !== 'string' || session.clientId !== CLIENT_ID) {
        return null
    }

    return {
        clientId: session.clientId,
        accessToken: session.accessToken,
        refreshToken: typeof session.refreshToken === 'string' ? session.refreshToken : null,
        expiresAt: typeof session.expiresAt === 'number' ? session.expiresAt : null,
    }
}

export async function getSession(key: SessionKey): Promise<StoredSession | null> {
    return asStoredSession((await readAll())[sessionId(key)])
}

/** The projects of a host that have a session. */
export async function listSessions(uiHost: string): Promise<{ teamId: number; expiresAt: number | null }[]> {
    const prefix = hostPrefix(uiHost)
    return Object.entries(await readAll()).flatMap(([id, value]) => {
        const session = asStoredSession(value)
        return session && id.startsWith(prefix)
            ? [{ teamId: Number(id.slice(prefix.length)), expiresAt: session.expiresAt }]
            : []
    })
}

async function update(change: (sessions: Record<string, unknown>) => void): Promise<void> {
    await updatePrivate(TOKENS_STORAGE_KEY, (stored) => {
        const sessions = Object.fromEntries(
            Object.entries(asRecord(stored)).filter(([, value]) => asStoredSession(value))
        )
        change(sessions)
        return sessions
    })
}

export async function saveSession(key: SessionKey, session: StoredSession): Promise<void> {
    await update((sessions) => {
        sessions[sessionId(key)] = session
    })
}

/** Changes the session only while it still holds `accessToken`, so a slow request can't undo a newer sign-in. */
export async function replaceSession(
    key: SessionKey,
    accessToken: string,
    session: StoredSession | null
): Promise<void> {
    await update((sessions) => {
        const id = sessionId(key)
        if (asStoredSession(sessions[id])?.accessToken !== accessToken) {
            return
        }

        if (session) {
            sessions[id] = session
        } else {
            delete sessions[id]
        }
    })
}
