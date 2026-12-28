import { IconExternal, IconPlus } from '@posthog/icons'
import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, Input, Text } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'

import { ExtensionToolLoading } from './ExtensionToolLoading'

interface ExtensionEntityListProps {
    /** For example "action", used in the search, empty state and saved copy. */
    noun: string
    pluralNoun: string
    items: { id: number; name: string | null }[] | null
    loading: boolean
    searchTerm: string
    onSearch: (searchTerm: string) => void
    onSelect: (id: number) => void
    onCreate: () => void
    /** The item the page just saved, with its page in PostHog. */
    saved: { name: string | null; url: string } | null
    viewAllUrl: string
    emptyText: string
    /** Shown above the search, for example a warning about the page. */
    notice?: JSX.Element | false
    hint?: string
    dataAttrs: { search: string; row: string; create: string; openSaved: string }
}

/** The list that opens the actions and experiments tools: search, pick an item to edit it, or make a new one. */
export function ExtensionEntityList({
    noun,
    pluralNoun,
    items,
    loading,
    searchTerm,
    onSearch,
    onSelect,
    onCreate,
    saved,
    viewAllUrl,
    emptyText,
    notice,
    hint,
    dataAttrs,
}: ExtensionEntityListProps): JSX.Element {
    return (
        <div data-quill className="flex flex-col gap-2">
            {notice}
            {saved && (
                <Callout tone="success" role="status">
                    <CalloutContent>
                        <CalloutDescription>Saved {saved.name ? `"${saved.name}"` : `the ${noun}`}.</CalloutDescription>
                    </CalloutContent>
                    <CalloutActions>
                        <Button
                            variant="outline"
                            render={<LinkPrimitive to={saved.url} target="_blank" />}
                            data-attr={dataAttrs.openSaved}
                        >
                            Open in PostHog <IconExternal />
                        </Button>
                    </CalloutActions>
                </Callout>
            )}
            <Input
                type="search"
                aria-label={`Search ${pluralNoun}`}
                placeholder={`Search ${pluralNoun}`}
                value={searchTerm}
                onChange={(event) => onSearch(event.target.value)}
                data-attr={dataAttrs.search}
            />
            {hint && (
                <Text size="xs" variant="muted" className="m-0">
                    {hint}
                </Text>
            )}
            {!items || (loading && items.length === 0) ? (
                <ExtensionToolLoading />
            ) : items.length === 0 ? (
                <Text size="xs" variant="muted" className="m-0 p-2">
                    {searchTerm ? `No ${pluralNoun} match your search.` : emptyText}
                </Text>
            ) : (
                <ol className="flex flex-col gap-px m-0 p-0 list-none">
                    {items.map((item, index) => (
                        <li key={item.id}>
                            <Button left size="row" onClick={() => onSelect(item.id)} data-attr={dataAttrs.row}>
                                <span className="inline-block min-w-6 text-muted-foreground">{index + 1}.</span>
                                <span className="truncate">
                                    {item.name || <span className="italic text-muted-foreground">Untitled</span>}
                                </span>
                            </Button>
                        </li>
                    ))}
                </ol>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="link" render={<LinkPrimitive to={viewAllUrl} target="_blank" />}>
                    View all {pluralNoun} <IconExternal />
                </Button>
                <Button variant="primary" onClick={onCreate} data-attr={dataAttrs.create}>
                    <IconPlus /> New {noun}
                </Button>
            </div>
        </div>
    )
}
