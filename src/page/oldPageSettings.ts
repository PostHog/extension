// Earlier versions saved settings under these names. They stay as they were, because this only deletes them.
const OLD_PREFIXES = [
    'posthogToolbarExtension.',
    'posthogExtension.toolbar.',
    'posthogExtension.lib.components.heatmap.',
]

/** Earlier versions left settings in the website's storage. Remove this once nobody updates from them. */
export function removeOldPageSettings(storage: Storage): void {
    for (const key of Object.keys(storage)) {
        if (OLD_PREFIXES.some((prefix) => key.startsWith(prefix))) {
            storage.removeItem(key)
        }
    }
}
