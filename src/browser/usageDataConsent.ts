import { extensionBrowser, isFirefox, isSafari } from './extensionApi'
import { readPrivate, writePrivate } from './privateStorage'

// Firefox's name for usage events. The manifest asks for it as optional.
const USAGE_DATA = 'technicalAndInteraction'

// Don't rename: a new key loses the answer that the person gave in the panel.
const ANSWER_KEY = 'posthogUsageDataAllowed'

/**
 * Whether the panel has to ask for consent itself. Chrome's store lists what the extension sends, and Firefox asks at
 * install. The App Store wants consent too, and Safari has no prompt for it.
 */
export function asksForUsageData(): boolean {
    return isSafari(extensionBrowser)
}

/** What the person answered in the panel, or null before they answer. */
export async function getUsageDataAnswer(): Promise<boolean | null> {
    const answer = await readPrivate(ANSWER_KEY)
    return typeof answer === 'boolean' ? answer : null
}

export async function saveUsageDataAnswer(allowed: boolean): Promise<void> {
    await writePrivate(ANSWER_KEY, allowed)

    const channel = new BroadcastChannel(ANSWER_KEY)
    channel.postMessage(null)
    channel.close()
}

/** Whether the extension may report how it is used. It stays off until the person agrees, except in Chrome. */
export async function isUsageDataAllowed(): Promise<boolean> {
    if (asksForUsageData()) {
        return (await getUsageDataAnswer()) === true
    }

    // Only Firefox has a permission for it.
    if (!isFirefox(extensionBrowser)) {
        return true
    }

    const { data_collection: allowed } = await extensionBrowser.permissions.getAll()
    return allowed.includes(USAGE_DATA)
}

/** Returns a function that removes the listeners. */
export function onUsageDataConsentChange(handler: (allowed: boolean) => void): () => void {
    const check = (): void => void isUsageDataAllowed().then(handler, () => handler(false))

    if (asksForUsageData()) {
        // Every window has a panel of its own, and all of them follow the answer.
        const channel = new BroadcastChannel(ANSWER_KEY)
        channel.addEventListener('message', check)
        return () => channel.close()
    }

    // Only in Firefox can the person change it in the browser's settings.
    if (!isFirefox(extensionBrowser)) {
        return () => undefined
    }

    const { onAdded, onRemoved } = extensionBrowser.permissions
    onAdded.addListener(check)
    onRemoved.addListener(check)
    return () => {
        onAdded.removeListener(check)
        onRemoved.removeListener(check)
    }
}
