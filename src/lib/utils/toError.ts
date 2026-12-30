// Third-party code on the website can reject with a non-Error value. html-to-image, for
// example, rejects with a raw DOM Event when a page resource fails to load. posthog-js serializes
// such a value into an exception with no message and no stack, so error tracking cannot triage it.
// Return real Errors unchanged; wrap anything else in an Error that keeps the original type.
export function toError(value: unknown, context?: string): Error {
    if (value instanceof Error) {
        return value
    }

    const type =
        value === null
            ? 'null'
            : typeof value === 'object'
              ? ((value as { constructor?: { name?: string } }).constructor?.name ?? 'object')
              : typeof value
    const error = new Error(context ? `${context} (threw ${type})` : `Non-Error value thrown (${type})`)
    error.name = 'NonError'
    return error
}
