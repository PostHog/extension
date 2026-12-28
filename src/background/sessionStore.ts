import { extensionBrowser } from '~/browser/extensionApi'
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

let locked: Promise<void> | null = null

/** Keeps content scripts out of the extension's storage, which Chrome lets them read unless this is set. */
export function lockStorage(): Promise<void> {
    locked ??= extensionBrowser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
    return locked
}

export function sessionId({ uiHost, teamId }: SessionKey): string {
    return `${uiHost}|${teamId}`
}

async function readAll(): Promise<Record<string, unknown>> {
    const stored = await extensionBrowser.storage.local.get(TOKENS_STORAGE_KEY)
    const sessions = stored[TOKENS_STORAGE_KEY]
    return typeof sessions === 'object' && sessions !== null ? (sessions as Record<string, unknown>) : {}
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

let lastWrite: Promise<void> = Promise.resolve()

/** Every session shares one storage item, so writes run one after another to not undo each other. */
function update(change: (sessions: Record<string, unknown>) => void): Promise<void> {
    const write = lastWrite.then(async () => {
        await lockStorage()
        const sessions = Object.fromEntries(
            Object.entries(await readAll()).filter(([, value]) => asStoredSession(value))
        )
        change(sessions)
        await extensionBrowser.storage.local.set({ [TOKENS_STORAGE_KEY]: sessions })
    })
    lastWrite = write.catch(() => undefined)
    return write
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

export async function deleteSession(key: SessionKey): Promise<void> {
    await update((sessions) => {
        delete sessions[sessionId(key)]
    })
}
