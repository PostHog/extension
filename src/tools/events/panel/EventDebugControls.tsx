import {
    IconBolt,
    IconClock,
    IconDownload,
    IconEye,
    IconHide,
    IconLogomark,
    IconPause,
    IconPlay,
    IconTrash,
    IconVideoCamera,
    IconX,
} from '@posthog/icons'
import {
    Badge,
    Button,
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
    Input,
} from '@posthog/quill'

import type { EventCategory } from '~/tools/events/eventCategories'

interface EventStreamControlsProps {
    searchText: string
    isPaused: boolean
    bufferedCount: number
    totalCount: number
    onSearch: (text: string) => void
    onTogglePaused: () => void
    onClear: () => void
    onClose?: () => void
    extension?: boolean
}

export function EventStreamControls({
    searchText,
    isPaused,
    bufferedCount,
    totalCount,
    onSearch,
    onTogglePaused,
    onClear,
    onClose,
    extension,
}: EventStreamControlsProps): JSX.Element {
    const pauseLabel = isPaused ? `Resume (${bufferedCount} buffered)` : 'Pause stream'
    return (
        <>
            <div className="flex items-center gap-1">
                <Input
                    className="min-w-0 flex-1"
                    autoFocus={!extension}
                    type="search"
                    size="sm"
                    aria-label="Filter events"
                    placeholder="Filter events (or /regex/)"
                    value={searchText}
                    onChange={(event) => onSearch(event.currentTarget.value)}
                    data-attr={extension ? 'toolbar-extension-events-search' : undefined}
                />
                <Badge variant={isPaused ? 'default' : 'success'}>{isPaused ? 'Paused' : 'Live'}</Badge>
                <Button
                    size="icon-sm"
                    aria-label={pauseLabel}
                    tooltip={pauseLabel}
                    onClick={onTogglePaused}
                    data-attr={extension ? 'toolbar-extension-events-pause' : undefined}
                >
                    {isPaused ? <IconPlay /> : <IconPause />}
                </Button>
                <Button
                    size="icon-sm"
                    aria-label="Clear events"
                    tooltip="Clear events"
                    disabledReason={totalCount === 0 ? 'No events to clear' : null}
                    onClick={onClear}
                    data-attr={extension ? 'toolbar-extension-events-clear' : undefined}
                >
                    <IconTrash />
                </Button>
                {onClose && (
                    <Button
                        size="icon-sm"
                        aria-label="Close event debugger"
                        tooltip="Close event debugger"
                        onClick={onClose}
                    >
                        <IconX />
                    </Button>
                )}
            </div>
            {isPaused && bufferedCount > 0 && (
                <div className="text-xs text-warning-foreground" role="status">
                    Paused. {bufferedCount} new {bufferedCount === 1 ? 'event is' : 'events are'} waiting.
                </div>
            )}
        </>
    )
}

interface EventFiltersProps {
    totalCount: number
    filteredCount: number
    countsByType: Record<EventCategory, number>
    selectedEventTypes: EventCategory[]
    hidePostHogProperties: boolean
    hidePostHogFlags: boolean
    relativeTimestamps: boolean
    onSelectType: (type: EventCategory, enabled: boolean) => void
    onHideProperties: (hide: boolean) => void
    onHideFlags: (hide: boolean) => void
    onToggleTimestamps: () => void
    onExport: () => void
    extension?: boolean
}

const eventTypes = [
    { type: 'posthog', label: 'PostHog events', icon: <IconLogomark /> },
    { type: 'custom', label: 'Custom events', icon: <IconBolt /> },
    { type: 'snapshot', label: 'Replay events', icon: <IconVideoCamera /> },
] as const

export function EventFilters({
    totalCount,
    filteredCount,
    countsByType,
    selectedEventTypes,
    hidePostHogProperties,
    hidePostHogFlags,
    relativeTimestamps,
    onSelectType,
    onHideProperties,
    onHideFlags,
    onToggleTimestamps,
    onExport,
    extension,
}: EventFiltersProps): JSX.Element {
    const timestampLabel = relativeTimestamps ? 'Show absolute timestamps' : 'Show relative timestamps'
    return (
        <div className="flex w-full flex-wrap items-center gap-1">
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger render={<Button size="sm" />}>
                    <IconHide /> Hide
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                    <DropdownMenuCheckboxItem
                        checked={hidePostHogProperties}
                        onCheckedChange={onHideProperties}
                        closeOnClick={false}
                    >
                        Hide PostHog properties
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem
                        checked={hidePostHogFlags}
                        onCheckedChange={onHideFlags}
                        closeOnClick={false}
                    >
                        Hide PostHog flags
                    </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <Button
                size="icon-sm"
                aria-label="Export events as JSON"
                tooltip="Export events as JSON"
                disabledReason={filteredCount === 0 ? 'No events to export' : null}
                onClick={onExport}
                data-attr={extension ? 'toolbar-extension-events-export' : undefined}
            >
                <IconDownload />
            </Button>
            <Button
                size="icon-sm"
                aria-label={timestampLabel}
                tooltip={timestampLabel}
                aria-pressed={relativeTimestamps}
                onClick={onToggleTimestamps}
            >
                <IconClock />
            </Button>
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger render={<Button size="sm" className="ms-auto" />}>
                    <IconEye />
                    {filteredCount === totalCount
                        ? `Showing ${totalCount}`
                        : `Showing ${filteredCount} of ${totalCount}`}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    {eventTypes.map(({ type, label, icon }) => (
                        <DropdownMenuCheckboxItem
                            key={type}
                            checked={selectedEventTypes.includes(type)}
                            onCheckedChange={(enabled) => onSelectType(type, enabled)}
                            closeOnClick={false}
                        >
                            {icon}
                            {label}
                            <span className="ms-auto tabular-nums text-muted-foreground">{countsByType[type]}</span>
                        </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    )
}
