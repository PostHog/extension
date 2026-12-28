import clsx from 'clsx'

import { IconCopy, IconLogomark, IconPin, IconPinFilled } from '@posthog/icons'
import {
    Button,
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
    Dot,
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@posthog/quill'

import { JSONViewer } from '~/lib/components/JSONViewer'
import { dayjs } from '~/lib/dayjs'
import { classifyEvent, EventCategory } from '~/shared/debug/eventCategories'
import { getCoreFilterDefinition, getExternalPropertySource } from '~/taxonomy/taxonomy'
import type { CoreFilterDefinition, EventType } from '~/types'

const CATEGORY_VARIANTS: Record<EventCategory, 'info' | 'success' | 'warning'> = {
    posthog: 'info',
    custom: 'success',
    snapshot: 'warning',
}

function EventTimestamp({ e, relative }: { e: EventType; relative?: boolean }): JSX.Element {
    const ts = dayjs(e.timestamp)

    if (relative) {
        return <span className="whitespace-nowrap">{ts.fromNow()}</span>
    }

    let formatString = 'HH:mm:ss'
    if (!ts.isSame(dayjs(), 'day')) {
        formatString = 'ddd HH:mm:ss'
    }

    return (
        <span className="whitespace-nowrap">
            <span>{ts.format(formatString)}</span>
            <span className="text-xs text-muted-foreground">{ts.format('.SSS')}</span>
        </span>
    )
}

function Definition({ name, definition }: { name: string; definition: CoreFilterDefinition | null }): JSX.Element {
    return (
        <span className="flex flex-col gap-1">
            <strong>{definition?.label ?? name}</strong>
            {definition?.description}
            {!!definition?.examples?.length && <span>Examples: {definition.examples.join(', ')}</span>}
            {definition && !definition.virtual && (
                <span>
                    Sent as <code>{name}</code>
                </span>
            )}
        </span>
    )
}

type EventProperties = Record<string, unknown> | never[]

function EventPropertyList({
    properties,
    searchText,
}: {
    properties: EventProperties
    searchText: string
}): JSX.Element {
    const rows = Object.entries(properties)
        .map(([name, value]) => {
            const definition = getCoreFilterDefinition(name, 'event_properties')
            return { name, value, definition, label: definition?.label || name }
        })
        .sort((a, b) => a.label.localeCompare(b.label))

    if (!rows.length) {
        return (
            <span className="text-xs text-muted-foreground">
                {searchText ? 'No matching properties' : 'No properties'}
            </span>
        )
    }

    return (
        <dl className="m-0 flex flex-col gap-1 text-xs">
            {rows.map(({ name, value, definition, label }) => {
                const source = getExternalPropertySource(name)
                return (
                    <div key={name} className="flex items-start justify-between gap-2">
                        <dt className="flex min-w-0 max-w-1/2 shrink-0 items-center gap-1 font-medium">
                            {source ? (
                                <span className="text-muted-foreground">{source}</span>
                            ) : (
                                (definition || name.startsWith('$')) && <IconLogomark className="size-3.5 shrink-0" />
                            )}
                            <Tooltip>
                                <TooltipTrigger render={<span tabIndex={0} className="truncate" />}>
                                    {label || '(empty string)'}
                                </TooltipTrigger>
                                <TooltipContent side="right">
                                    <Definition name={name} definition={definition} />
                                </TooltipContent>
                            </Tooltip>
                        </dt>
                        <dd className="m-0 min-w-0 [overflow-wrap:anywhere]">
                            {value !== null && typeof value === 'object' ? (
                                <JSONViewer src={value} collapsed={1} />
                            ) : (
                                <span className="whitespace-pre-wrap font-mono">{String(value)}</span>
                            )}
                        </dd>
                    </div>
                )
            })}
        </dl>
    )
}

export function EventRow({
    e,
    expanded,
    isPinned,
    expandedProperties,
    searchText,
    relativeTimestamps,
    onToggleExpand,
    onTogglePin,
}: {
    e: EventType
    expanded: boolean
    isPinned: boolean
    expandedProperties: EventProperties
    searchText: string
    relativeTimestamps: boolean
    onToggleExpand: () => void
    onTogglePin: (eventId: string) => void
}): JSX.Element {
    const category = classifyEvent(e)

    const definition = getCoreFilterDefinition(e.event, 'events')
    const pinLabel = isPinned ? 'Unpin event' : 'Pin event'
    const handleCopyPayload = (): void => {
        const payload = { event: e.event, timestamp: e.timestamp, properties: e.properties, uuid: e.uuid }
        void navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
    }

    return (
        <Collapsible
            open={expanded}
            onOpenChange={onToggleExpand}
            className={clsx('group/row', isPinned && 'bg-muted')}
        >
            <div className="flex items-center gap-1">
                <Tooltip>
                    <TooltipTrigger render={<CollapsibleTrigger className="min-w-0 flex-1" />}>
                        <Dot variant={CATEGORY_VARIANTS[category]} />
                        <span className="flex-1 truncate text-left font-medium">
                            {definition?.label || e.event || '(empty string)'}
                        </span>
                        <EventTimestamp e={e} relative={relativeTimestamps} />
                    </TooltipTrigger>
                    <TooltipContent side="right">
                        <Definition name={e.event} definition={definition} />
                    </TooltipContent>
                </Tooltip>
                <Button
                    size="icon-sm"
                    aria-label={pinLabel}
                    tooltip={pinLabel}
                    aria-pressed={isPinned}
                    className={clsx(
                        !isPinned && 'opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100'
                    )}
                    onClick={() => {
                        if (e.uuid) {
                            onTogglePin(e.uuid)
                        }
                    }}
                >
                    {isPinned ? <IconPinFilled className="text-warning-foreground" /> : <IconPin />}
                </Button>
            </div>
            <CollapsibleContent className="flex flex-col gap-1 px-2 pb-2">
                <Button size="sm" className="self-end" onClick={handleCopyPayload} tooltip="Copy event payload as JSON">
                    <IconCopy /> Copy payload
                </Button>
                {expanded && <EventPropertyList properties={expandedProperties} searchText={searchText} />}
            </CollapsibleContent>
        </Collapsible>
    )
}
