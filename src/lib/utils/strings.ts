import { humanFriendlyNumber } from '~/lib/utils/numbers'

export function pluralize(count: number, singular: string, plural?: string, includeNumber: boolean = true): string {
    if (!plural) {
        plural = singular + 's'
    }
    const form = count === 1 ? singular : plural
    return includeNumber ? `${humanFriendlyNumber(count)} ${form}` : form
}

export function toString(input?: any): string {
    return input?.toString() || ''
}
