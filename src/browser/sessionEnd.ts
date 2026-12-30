import type { SessionKey } from '~/messaging/backgroundMessages'

const CHANNEL = 'posthogSessionEnd'

/**
 * Tells every open panel that PostHog refused a session. The background says it, because it's the only one that always
 * knows: the page whose request was refused can be gone by then.
 */
export function announceSessionEnd({ uiHost, teamId }: SessionKey): void {
    const channel = new BroadcastChannel(CHANNEL)
    channel.postMessage({ uiHost, teamId } satisfies SessionKey)
    channel.close()
}

/** Returns a function that removes the listener. */
export function onSessionEnd(handler: (key: SessionKey) => void): () => void {
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = ({ data }: MessageEvent<SessionKey>) => handler(data)
    return () => channel.close()
}
