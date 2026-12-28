import type { DateMappingOption } from '~/types'

const DATE_UNITS = {
    y: 'year',
    q: 'quarter',
    m: 'month',
    w: 'week',
    d: 'day',
    h: 'hour',
    M: 'minute',
    s: 'second',
} as const

/** Names a relative date range the way the picker does, for example "Last 7 days" for `-7d`. */
export function dateFilterToText(
    dateFrom: string | null | undefined,
    dateTo: string | null | undefined,
    defaultValue: string | null,
    dateOptions: DateMappingOption[]
): string | null {
    const from = dateFrom || undefined
    const to = dateTo || undefined

    const option = dateOptions.find(({ values }) => values[0] === from && values[1] === to)
    if (option) {
        return option.key
    }

    if (from) {
        const unit = DATE_UNITS[from.slice(-1) as keyof typeof DATE_UNITS]
        const amount = parseInt(from.slice(1, -1))
        if (unit && amount) {
            return `Last ${amount} ${unit}${amount > 1 ? 's' : ''}`
        }
    }

    return defaultValue
}
