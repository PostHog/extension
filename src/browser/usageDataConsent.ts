import { extensionBrowser, isFirefox } from './extensionApi'

// Firefox's name for usage events. The manifest asks for it as optional.
const USAGE_DATA = 'technicalAndInteraction'

/**
 * Whether the extension may report how it is used. Firefox asks the person and leaves it off until they agree. Chrome
 * has no such permission, and its store lists what the extension sends.
 */
export async function isUsageDataAllowed(): Promise<boolean> {
    // Only Firefox has a permission for it.
    if (!isFirefox(extensionBrowser)) {
        return true
    }

    const { data_collection: allowed } = await extensionBrowser.permissions.getAll()
    return allowed.includes(USAGE_DATA)
}

/** Returns a function that removes the listeners. */
export function onUsageDataConsentChange(handler: (allowed: boolean) => void): () => void {
    // Only in Firefox can the person change it, in the browser's settings.
    if (!isFirefox(extensionBrowser)) {
        return () => undefined
    }

    const { onAdded, onRemoved } = extensionBrowser.permissions
    const check = (): void => void isUsageDataAllowed().then(handler, () => handler(false))
    onAdded.addListener(check)
    onRemoved.addListener(check)
    return () => {
        onAdded.removeListener(check)
        onRemoved.removeListener(check)
    }
}
