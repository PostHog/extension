const SESSION_RECORDING_REMOTE_CONFIG_KEY = '$session_recording_remote_config'
// Older posthog-js versions store only the masking settings, under this key.
const SESSION_RECORDING_MASKING_KEY = '$session_recording_masking'

const PAGE_ONLY_KEYS = ['blockClass', 'maskTextClass', 'maskInputOptions']
const PAGE_OR_PROJECT_KEYS = ['blockSelector', 'maskTextSelector', 'maskAllInputs']

interface ReplayPosthog {
    config?: { session_recording?: object }
    get_property?: (key: string) => unknown
}

/** The values come from the page, so most of them can have any type. */
interface ReplayMaskingConfig extends Record<string, unknown> {
    maskInputOptions?: Record<string, unknown>
}

/** The page owns these objects, so a getter that throws must not discard the other settings. */
function readOrUndefined(get: () => unknown): unknown {
    try {
        return get() ?? undefined
    } catch {
        return undefined
    }
}

function projectMaskingConfig(posthog: ReplayPosthog): Record<string, unknown> {
    const masking = readOrUndefined(() => {
        const stored = posthog.get_property?.(SESSION_RECORDING_REMOTE_CONFIG_KEY)
        // Older posthog-js versions store the config as a JSON string.
        return (typeof stored === 'string' ? JSON.parse(stored) : stored)?.masking
    })
    return (masking ?? readOrUndefined(() => posthog.get_property?.(SESSION_RECORDING_MASKING_KEY)) ?? {}) as Record<
        string,
        unknown
    >
}

/** The page's masking settings, with the project's settings where the page sets none, as in posthog-js. */
export function replayMaskingConfig(posthog: ReplayPosthog): ReplayMaskingConfig {
    const page = (readOrUndefined(() => posthog.config?.session_recording) ?? {}) as Record<string, unknown>
    const project = projectMaskingConfig(posthog)
    return Object.fromEntries(
        [
            ...PAGE_ONLY_KEYS.map((key) => [key, readOrUndefined(() => page[key])]),
            ...PAGE_OR_PROJECT_KEYS.map((key) => [key, readOrUndefined(() => page[key]) ?? project[key]]),
        ].filter(([, value]) => value !== undefined && value !== null)
    )
}
