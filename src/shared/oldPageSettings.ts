const OLD_PREFIX = 'posthogToolbarExtension.'

/** Version 0.6 left its settings in the website's storage. Remove this once nobody updates from it. */
export function removeOldPageSettings(storage: Storage): void {
    for (const key of Object.keys(storage)) {
        if (key.startsWith(OLD_PREFIX)) {
            storage.removeItem(key)
        }
    }
}
