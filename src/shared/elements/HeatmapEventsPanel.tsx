import { useActions, useValues } from 'kea'

import { Button, DataTable, type DataTableProps, Skeleton, Text } from '@posthog/quill'

import { heatmapDataLogic } from '~/lib/components/heatmaps/heatmapDataLogic'
import type { HeatmapEvent } from '~/lib/components/heatmaps/types'
import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { humanFriendlyDetailedTime } from '~/lib/utils/datetime'
import { toolbarAppUrl } from '~/shared/toolbarConfigLogic'
import { ToolbarDialog } from '~/shared/ToolbarDialog'
import { urls } from '~/shared/urls'

const columns: DataTableProps<HeatmapEvent, unknown>['columns'] = [
    {
        header: 'Time',
        accessorKey: 'timestamp',
        sortingFn: (a, b) => Date.parse(a.original.timestamp) - Date.parse(b.original.timestamp),
        cell: ({ row }) => humanFriendlyDetailedTime(row.original.timestamp),
    },
    {
        header: 'Type',
        accessorKey: 'type',
        sortingFn: (a, b) => a.original.type.localeCompare(b.original.type),
    },
    {
        header: 'User',
        accessorKey: 'distinct_id',
        sortingFn: (a, b) => a.original.distinct_id.localeCompare(b.original.distinct_id),
        meta: { expand: true },
        cell: ({ row }) => (
            <span className="ph-no-capture block max-w-52 truncate" translate="no">
                {row.original.distinct_id}
            </span>
        ),
    },
    {
        id: 'session',
        header: () => <span className="sr-only">Session</span>,
        cell: ({ row }) =>
            row.original.session_id ? (
                <Button
                    size="xs"
                    variant="link"
                    nativeButton={false}
                    render={
                        <LinkPrimitive
                            to={toolbarAppUrl(urls.sessionProfile(row.original.session_id))}
                            target="_blank"
                        />
                    }
                >
                    View session
                </Button>
            ) : null,
    },
]

export function HeatmapEventsPanel(): JSX.Element | null {
    const logic = heatmapDataLogic({ context: 'toolbar' })
    const { showEventsPanel, areaEvents, areaEventsLoading, areaEventsLoadingMore } = useValues(logic)
    const { setShowEventsPanel, clearSelectedArea, loadMoreAreaEvents } = useActions(logic)

    if (!showEventsPanel) {
        return null
    }

    const handleClose = (): void => {
        setShowEventsPanel(false)
        clearSelectedArea()
    }

    return (
        <ToolbarDialog
            open
            title="Events in this area"
            onClose={handleClose}
            size="wide"
            footer={
                !areaEventsLoading &&
                areaEvents?.has_more &&
                !!areaEvents.results.length && (
                    <Button variant="outline" onClick={() => loadMoreAreaEvents()} loading={areaEventsLoadingMore}>
                        Load more events
                    </Button>
                )
            }
        >
            {areaEventsLoading ? (
                <div className="flex flex-col gap-2" role="status">
                    <span className="sr-only">Loading events…</span>
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                </div>
            ) : areaEvents?.results.length ? (
                <div className="flex min-w-0 flex-col gap-2">
                    <Text size="sm" aria-live="polite">
                        {areaEvents.total_count} event{areaEvents.total_count !== 1 ? 's' : ''} found
                        {areaEvents.has_more && ` (showing ${areaEvents.results.length})`}
                    </Text>
                    <Text size="xs" variant="muted">
                        These are raw events at this exact coordinate. The heatmap uses interpolation, so the count you
                        see on hover may differ.
                    </Text>
                    <DataTable
                        data={areaEvents.results}
                        columns={columns}
                        size="sm"
                        stickyHeader
                        fullWidth
                        className="max-h-[400px]"
                    />
                </div>
            ) : (
                <Text size="sm" variant="muted" className="p-8 text-center">
                    No events found in this area.
                </Text>
            )}
        </ToolbarDialog>
    )
}
