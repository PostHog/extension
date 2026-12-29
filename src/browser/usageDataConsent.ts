import { extensionBrowser } from './extensionApi'

// Firefox's name for usage events. The manifest asks for it as optional.
const USAGE_DATA = 'technicalAndInteraction'

/**
 * Whether the extension may report how it is used. Firefox asks the person and leaves it off until they agree. Chrome
 * has no such permission, and its store lists what the extension sends.
 */
export async function isUsageDataAllowed(): Promise<boolean> {
    const { data_collection: allowed } = await extensionBrowser.permissions.getAll()
    return allowed === undefined || allowed.includes(USAGE_DATA)
}

/** Returns a function that removes the listeners. */
export function onUsageDataConsentChange(handler: (allowed: boolean) => void): () => void {
    const { onAdded, onRemoved } = extensionBrowser.permissions
    const check = (): void => void isUsageDataAllowed().then(handler, () => handler(false))
    onAdded.addListener(check)
    onRemoved.addListener(check)
    return () => {
        onAdded.removeListener(check)
        onRemoved.removeListener(check)
    }
}
