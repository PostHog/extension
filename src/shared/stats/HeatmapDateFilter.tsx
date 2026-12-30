import { useState } from 'react'

import { IconCalendar, IconCheck, IconChevronDown } from '@posthog/icons'
import {
    Button,
    CUSTOM_RANGE,
    DatePicker,
    DateTimePicker,
    NumberFieldRoot,
    NumberFieldInput,
    NumberFieldIncrement,
    NumberFieldDecrement,
    NumberFieldGroup,
    Popover,
    PopoverContent,
    PopoverTrigger,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
    Separator,
    Text,
} from '@posthog/quill'

import { heatmapDateOptions } from '~/lib/components/heatmaps/heatmapFilters'
import type { CommonFilters } from '~/lib/components/heatmaps/types'
import { dayjs } from '~/lib/dayjs'
import { dateFilterToText } from '~/lib/utils/dateFilters'
import { formatDate, formatDateRange, isDate } from '~/lib/utils/datetime'

interface HeatmapDateFilterProps {
    filters: CommonFilters
    onChange: (filters: CommonFilters) => void
}

const rollingUnits = [
    { value: 'd', label: 'days' },
    { value: 'w', label: 'weeks' },
    { value: 'm', label: 'months' },
    { value: 'y', label: 'years' },
]

function RollingRange({
    dateFrom,
    onApply,
}: {
    dateFrom?: string | null
    onApply: (value: string) => void
}): JSX.Element {
    const current = dateFrom?.match(/^-(\d+)([dwmy])$/)
    const [amount, setAmount] = useState<number | null>(current ? Number(current[1]) : 3)
    const [unit, setUnit] = useState(current?.[2] ?? 'd')
    return (
        <div className="flex flex-col gap-1">
            <Text size="xs">In the last</Text>
            <div className="flex items-center gap-1">
                <NumberFieldRoot value={amount} onValueChange={setAmount} min={1} step={1} className="min-w-0 flex-1">
                    <NumberFieldGroup>
                        <NumberFieldDecrement aria-label="Decrease rolling date range" />
                        <NumberFieldInput aria-label="Rolling date range" data-attr="rolling-date-range-input" />
                        <NumberFieldIncrement aria-label="Increase rolling date range" />
                    </NumberFieldGroup>
                </NumberFieldRoot>
                <Select<string>
                    modal={false}
                    items={rollingUnits}
                    value={unit}
                    onValueChange={(value) => value && setUnit(value)}
                >
                    <SelectTrigger aria-label="Date range unit" data-attr="rolling-date-range-date-options-selector">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                        {rollingUnits.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Button
                    variant="outline"
                    data-attr="rolling-date-range-filter"
                    disabledReason={!amount ? 'Enter a date range' : undefined}
                    onClick={() => amount && onApply(`-${Math.round(amount)}${unit}`)}
                >
                    Apply
                </Button>
            </div>
        </div>
    )
}

function dateLabel({ date_from: from, date_to: to }: CommonFilters): string {
    if (from && isDate.test(from)) {
        return to ? formatDateRange(dayjs(from), dayjs(to)) : `${formatDate(dayjs(from))} to now`
    }

    return dateFilterToText(from, to, null, heatmapDateOptions) ?? 'Date range'
}

export function HeatmapDateFilter({ filters, onChange }: HeatmapDateFilterProps): JSX.Element {
    const [open, setOpen] = useState(false)
    const [view, setView] = useState<'presets' | 'range' | 'since'>('presets')
    const { date_from: from, date_to: to } = filters
    const label = dateLabel(filters)
    const apply = (dateFrom: string, dateTo: string | null = null): void => {
        onChange({ ...filters, date_from: dateFrom, date_to: dateTo })
        setOpen(false)
    }

    const returnToPresets = (): void => setView('presets')
    const start = from && isDate.test(from) ? dayjs(from).toDate() : new Date()
    const end = to && isDate.test(to) ? dayjs(to).toDate() : new Date()
    return (
        <Popover
            modal={false}
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    returnToPresets()
                }

                setOpen(next)
            }}
        >
            <PopoverTrigger
                render={<Button variant="outline" className="min-w-0 max-w-full" data-attr="date-filter" />}
            >
                <IconCalendar />
                <span className="truncate">{label}</span>
                <IconChevronDown data-icon="inline-end" />
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className="max-h-[var(--available-height)] w-fit max-w-[var(--available-width)] overflow-y-auto p-1"
                aria-label="Heatmap date range"
            >
                {view === 'range' ? (
                    <DateTimePicker
                        value={{ start, end, range: CUSTOM_RANGE }}
                        ranges={[]}
                        compact
                        showTime={false}
                        showHeader={false}
                        className="shadow-none ring-0"
                        onCancel={returnToPresets}
                        onApply={({ start, end }) =>
                            apply(
                                dayjs(start).format('YYYY-MM-DD'),
                                dayjs(end).endOf('day').format('YYYY-MM-DDTHH:mm:ss')
                            )
                        }
                    />
                ) : view === 'since' ? (
                    <DatePicker
                        value={start}
                        onApply={(date) => apply(dayjs(date).format('YYYY-MM-DD'))}
                        onCancel={returnToPresets}
                        className="shadow-none ring-0"
                    />
                ) : (
                    <div className="flex w-72 max-w-full flex-col">
                        {heatmapDateOptions.map(({ key, values, inactive }) => {
                            const active = from === values[0] && (to ?? null) === (values[1] ?? null)
                            if (inactive && !active) {
                                return null
                            }

                            return (
                                <Button
                                    key={key}
                                    size="row"
                                    left
                                    data-attr={`date-filter-${key.toLowerCase().replace(/\s+/g, '-')}`}
                                    aria-pressed={active}
                                    onClick={() => apply(values[0], values[1])}
                                >
                                    {key}
                                    {active && <IconCheck className="ms-auto" />}
                                </Button>
                            )
                        })}
                        <div className="p-2">
                            <RollingRange dateFrom={from} onApply={apply} />
                        </div>
                        <Separator />
                        <Button size="row" left onClick={() => setView('since')}>
                            From custom date until now…
                        </Button>
                        <Button size="row" left onClick={() => setView('range')}>
                            Custom fixed date range…
                        </Button>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    )
}
