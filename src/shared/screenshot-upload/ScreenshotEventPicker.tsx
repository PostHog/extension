import { useId } from 'react'

import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
    Field,
    FieldLabel,
    Spinner,
} from '@posthog/quill'

interface ScreenshotEventPickerProps<T> {
    query: string
    events: T[]
    selected: T | null
    loading: boolean
    uploading: boolean
    onSearch: (query: string) => void
    onSelect: (event: T) => void
    dataAttr?: string
}

export function ScreenshotEventPicker<T extends { id: string; name: string }>({
    query,
    events,
    selected,
    loading,
    uploading,
    onSearch,
    onSelect,
    dataAttr,
}: ScreenshotEventPickerProps<T>): JSX.Element {
    const id = useId()

    return (
        <Field>
            <FieldLabel htmlFor={id}>Event name</FieldLabel>
            <Combobox<T>
                modal={false}
                items={loading || !query.trim() ? [] : events}
                filter={null}
                value={selected}
                inputValue={query}
                itemToStringLabel={(event) => event.name}
                itemToStringValue={(event) => event.id}
                isItemEqualToValue={(a, b) => a.id === b.id}
                onInputValueChange={(value, { reason }) => {
                    if (reason === 'input-change' || reason === 'input-clear') {
                        onSearch(value)
                    }
                }}
                onValueChange={(event) => {
                    if (event) {
                        onSelect(event)
                    }
                }}
            >
                <ComboboxInput
                    id={id}
                    showTrigger={false}
                    placeholder="Search for an event"
                    data-attr={dataAttr}
                    disabledReason={uploading && 'Uploading…'}
                />
                <ComboboxContent>
                    <ComboboxEmpty>
                        {loading ? (
                            <Spinner aria-label="Loading events" />
                        ) : query.trim() ? (
                            'No events match this name.'
                        ) : (
                            'Type to search events'
                        )}
                    </ComboboxEmpty>
                    <ComboboxList>
                        {(event: T) => (
                            <ComboboxItem key={event.id} value={event}>
                                <span className="truncate" translate="no">
                                    {event.name}
                                </span>
                            </ComboboxItem>
                        )}
                    </ComboboxList>
                </ComboboxContent>
            </Combobox>
        </Field>
    )
}
