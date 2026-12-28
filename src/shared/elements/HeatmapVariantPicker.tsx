import { useRef, useState } from 'react'

import {
    Button,
    Combobox,
    ComboboxTrigger,
    ComboboxInput,
    ComboboxContent,
    ComboboxList,
    ComboboxLabel,
    ComboboxGroup,
    ComboboxItem,
    ComboboxEmpty,
    ComboboxCollection,
} from '@posthog/quill'

import { HeatmapVariantFilter, HeatmapVariantFlag } from '~/lib/components/heatmaps/heatmapVariantFilter'
import { createFuseSearch } from '~/lib/utils/fuseSearch'

const searchVariants = createFuseSearch<{ key: string; label: string; variant: string }>(['label', 'variant'])

const optionKey = ({ flagKey, variant }: HeatmapVariantFilter): string => JSON.stringify([flagKey, variant])

export interface HeatmapVariantPickerProps {
    variantFilter: HeatmapVariantFilter | null
    variantFlags: HeatmapVariantFlag[]
    variantFilterGate: boolean
    onChange: (variantFilter: HeatmapVariantFilter | null) => void
    'data-attr': string
}

export function HeatmapVariantPicker({
    variantFilter,
    variantFlags,
    variantFilterGate,
    onChange,
    'data-attr': dataAttr,
}: HeatmapVariantPickerProps): JSX.Element | null {
    const [query, setQuery] = useState('')
    const trigger = useRef<HTMLButtonElement>(null)

    // A persisted filter stays visible so it can be cleared, even when its flag or the gate no longer loads.
    if (!variantFilter && (!variantFilterGate || !variantFlags.length)) {
        return null
    }

    const variants = new Map(
        variantFlags.flatMap(({ variants }) => variants.map((option) => [optionKey(option), option] as const))
    )
    const label = (option: HeatmapVariantFilter): string => `${option.flagKey}: ${option.variant}`

    const options = [
        { key: 'all', label: 'All variants', variant: '' },
        ...Array.from(variants, ([key, option]) => ({
            key,
            label: label(option),
            variant: option.variant,
        })),
    ]
    const matches = new Set(searchVariants(options, query).map(({ key }) => key))
    const groups = [
        { value: '', items: ['all'] },
        ...variantFlags.map(({ flagKey, variants }) => ({ value: flagKey, items: variants.map(optionKey) })),
    ]
        .map((group) => ({ ...group, items: group.items.filter((key) => matches.has(key)) }))
        .filter((group) => group.items.length > 0)
    return (
        <Combobox<string>
            modal={false}
            items={groups}
            filter={null}
            inputValue={query}
            onInputValueChange={setQuery}
            onOpenChange={(open) => {
                if (!open) {
                    setQuery('')
                }
            }}
            value={variantFilter ? optionKey(variantFilter) : 'all'}
            itemToStringLabel={(key) => {
                const option = variants.get(key)
                return option ? label(option) : 'All variants'
            }}
            onValueChange={(key) => onChange(key ? (variants.get(key) ?? null) : null)}
        >
            <ComboboxTrigger
                ref={trigger}
                data-attr={dataAttr}
                render={
                    <Button
                        className="min-w-0 max-w-full"
                        variant="outline"
                        tooltip="Heatmap: sessions that were shown this variant. Clickmap: clicks from people in this variant, even if they weren't shown it."
                    />
                }
            >
                <span className="truncate">{variantFilter ? label(variantFilter) : 'All variants'}</span>
            </ComboboxTrigger>
            <ComboboxContent anchor={trigger} className="w-72 max-w-[var(--available-width)]">
                <ComboboxInput
                    aria-label="Search flags or variants"
                    placeholder="Search flags or variants"
                    data-attr={`${dataAttr}-search`}
                    showTrigger={false}
                />
                <ComboboxEmpty>No matching flags or variants.</ComboboxEmpty>
                <ComboboxList>
                    {(group: { value: string; items: string[] }) => (
                        <ComboboxGroup key={group.value} items={group.items}>
                            {group.value && <ComboboxLabel className="wrap-anywhere">{group.value}</ComboboxLabel>}
                            <ComboboxCollection>
                                {(key: string) => (
                                    <ComboboxItem key={key} value={key}>
                                        <span className="whitespace-normal wrap-anywhere">
                                            {variants.get(key)?.variant ?? 'All variants'}
                                        </span>
                                    </ComboboxItem>
                                )}
                            </ComboboxCollection>
                        </ComboboxGroup>
                    )}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    )
}
