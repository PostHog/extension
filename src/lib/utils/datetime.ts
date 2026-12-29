import { dayjs } from '~/lib/dayjs'

const DATE_FORMAT = 'MMMM D, YYYY'
const DATE_FORMAT_WITHOUT_YEAR = 'MMMM D'

export const isDate = /([0-9]{4}-[0-9]{2}-[0-9]{2})/

export function humanFriendlyDetailedTime(date: string | null | undefined): string {
    if (!date) {
        return 'Never'
    }

    const parsedDate = dayjs(date)
    const now = dayjs()
    if (parsedDate.isSame(now, 'minute')) {
        return 'Just now'
    }

    if (parsedDate.isSame(now, 'day')) {
        return parsedDate.format('[Today] h:mm:ss A')
    }

    if (parsedDate.isSame(now.subtract(1, 'day'), 'day')) {
        return parsedDate.format('[Yesterday] h:mm:ss A')
    }

    return parsedDate.format('MMMM DD, YYYY h:mm:ss A')
}

export function formatDate(date: dayjs.Dayjs): string {
    return date.format(DATE_FORMAT)
}

export function formatDateRange(from: dayjs.Dayjs, to: dayjs.Dayjs): string {
    const fromFormat = from.year() === to.year() ? DATE_FORMAT_WITHOUT_YEAR : DATE_FORMAT
    return `${from.format(fromFormat)} - ${to.format(DATE_FORMAT)}`
}
