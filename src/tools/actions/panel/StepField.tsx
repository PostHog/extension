import { Field as KeaField } from 'kea-forms'
import type { ChangeEvent, SyntheticEvent } from 'react'

import {
    Button,
    Checkbox,
    Field,
    FieldDescription,
    FieldError,
    Input,
    Textarea,
    ToggleGroup,
    ToggleGroupItem,
} from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { ActionStepForm } from '~/tools/actions/types'
import { SelectorCount } from '~/tools/elements/panel/SelectorCount'

interface StepFieldProps {
    item: 'href' | 'text' | 'selector' | 'url'
    step: ActionStepForm
    label: string
    caption?: string | JSX.Element
}

function hrefSelector(step: ActionStepForm): string | null {
    if (!step.href) {
        return null
    }

    // see https://developer.mozilla.org/en-US/docs/Web/CSS/Attribute_selectors#links
    const matchOperator = {
        // Link whose value is exactly step.href.
        ['exact']: '=',
        // Links with step.href anywhere in the URL
        ['contains']: '*=',
        // CSS selector can't match on regex
        ['regex']: null,
    }[step.href_matching || 'exact']

    if (!matchOperator) {
        return null
    }

    return `a[href${matchOperator}"${CSS.escape(step.href)}"]`
}

export function StepField({ step, item, label, caption }: StepFieldProps): JSX.Element {
    const selected = step[`${item}_selected`]
    const selector = item === 'href' ? hrefSelector(step) : item === 'selector' ? step.selector : null

    return (
        <Field>
            <div className="flex flex-wrap items-center justify-between gap-1">
                <KeaField name={`${item}_selected`} noStyle>
                    {({ onChange, value }) => (
                        <Checkbox onCheckedChange={onChange} checked={!!value}>
                            {label}
                        </Checkbox>
                    )}
                </KeaField>
                {selector && <SelectorCount selector={selector} />}
            </div>
            {caption && <FieldDescription>{caption}</FieldDescription>}
            {item !== 'selector' && (
                <KeaField name={`${item}_matching`} noStyle>
                    {({ value, onChange }) => (
                        <ToggleGroup
                            variant="outline"
                            aria-label={`${label} matching`}
                            className={selected ? 'w-full' : 'w-full opacity-50'}
                            value={[value ?? (item === 'url' ? 'contains' : 'exact')]}
                            onValueChange={([matching]) => {
                                if (matching) {
                                    onChange(matching)
                                }
                            }}
                        >
                            <ToggleGroupItem className="flex-1" value="exact">
                                Exact
                            </ToggleGroupItem>
                            <ToggleGroupItem className="flex-1" value="regex">
                                Regex
                            </ToggleGroupItem>
                            <ToggleGroupItem className="flex-1" value="contains">
                                Contains
                            </ToggleGroupItem>
                        </ToggleGroup>
                    )}
                </KeaField>
            )}
            <KeaField name={item} noStyle>
                {({ value, onChangeEvent, id, error, onBlur }) => {
                    const Control = item === 'selector' ? Textarea : Input
                    return (
                        <>
                            <Control
                                id={id}
                                aria-label={label}
                                aria-invalid={!!error}
                                className={selected ? undefined : 'opacity-50'}
                                value={value ?? ''}
                                onKeyDown={(event: SyntheticEvent) => event.stopPropagation()}
                                onFocus={(event: SyntheticEvent) => event.stopPropagation()}
                                onBlur={(event: SyntheticEvent) => {
                                    event.stopPropagation()
                                    onBlur()
                                }}
                                onChange={(event: ChangeEvent) => {
                                    event.stopPropagation()
                                    onChangeEvent(event)
                                }}
                            />
                            <FieldError>{error}</FieldError>
                        </>
                    )
                }}
            </KeaField>
            {item === 'url' && step.url_matching === 'contains' && (
                <FieldDescription>
                    Use <code>%</code> for wildcard, for example: <code>/user/%/edit</code>.
                </FieldDescription>
            )}
            {item === 'url' && step.url_matching === 'regex' && (
                <FieldDescription>
                    <Button
                        variant="link"
                        size="inline"
                        nativeButton={false}
                        render={<LinkPrimitive to="https://github.com/google/re2/wiki/Syntax" target="_blank" />}
                    >
                        RE2 syntax applies.
                    </Button>
                </FieldDescription>
            )}
        </Field>
    )
}
