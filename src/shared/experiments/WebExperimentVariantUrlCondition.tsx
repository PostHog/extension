import { useId } from 'react'

import {
    Field,
    FieldLabel,
    FieldDescription,
    Input,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@posthog/quill'

import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'
import type { WebExperimentUrlMatchType } from '~/shared/types'

const URL_MATCH_OPTIONS: { value: WebExperimentUrlMatchType; label: string }[] = [
    { value: 'icontains', label: 'contains' },
    { value: 'not_icontains', label: 'does not contain' },
    { value: 'exact', label: 'is' },
    { value: 'is_not', label: 'is not' },
    { value: 'regex', label: 'matches regex' },
    { value: 'not_regex', label: 'does not match regex' },
]

interface WebExperimentVariantUrlConditionProps {
    variant: string
}

export function WebExperimentVariantUrlCondition({ variant }: WebExperimentVariantUrlConditionProps): JSX.Element {
    const { variants, setVariantUrlCondition } = useWebExperimentEditor()
    const conditions = variants[variant]?.conditions
    const url = conditions?.url ?? ''
    const urlMatchType = conditions?.urlMatchType ?? 'icontains'

    const id = useId()
    return (
        <Field>
            <FieldLabel htmlFor={id}>Pages to change</FieldLabel>
            <div className="flex flex-wrap items-center gap-2">
                <span>URL</span>
                <Select<WebExperimentUrlMatchType>
                    modal={false}
                    items={URL_MATCH_OPTIONS}
                    value={urlMatchType}
                    onValueChange={(match) => {
                        if (match !== null) {
                            setVariantUrlCondition(variant, url, match)
                        }
                    }}
                >
                    <SelectTrigger aria-label="URL match type" data-attr="web-experiment-variant-url-match-type">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {URL_MATCH_OPTIONS.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Input
                    id={id}
                    size="sm"
                    className="flex-1 min-w-40"
                    value={url}
                    onChange={(event) => setVariantUrlCondition(variant, event.target.value, urlMatchType)}
                    placeholder="https://example.com/pricing"
                    data-attr="web-experiment-variant-url"
                />
            </div>
            <FieldDescription>Leave empty to change every page the element is on.</FieldDescription>
        </Field>
    )
}
