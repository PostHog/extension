export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}

/** The value, or an empty record when it isn't one. */
export function asRecord(value: unknown): Record<string, unknown> {
    return isRecord(value) ? value : {}
}
