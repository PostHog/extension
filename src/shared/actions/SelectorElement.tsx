import { Fragment } from 'react'

import { Button } from '@posthog/quill'

import type { ParsedCSSSelector } from '~/lib/components/HTMLElementsDisplay/preselectWithCSS'
import type { ElementType } from '~/types'

interface SelectorElementProps {
    element: ElementType
    depth: number
    selected: ParsedCSSSelector
    onChange: (selection: ParsedCSSSelector) => void
}

export function SelectorElement({ element, depth, selected, onChange }: SelectorElementProps): JSX.Element {
    const part = (attribute: string, value: string, label = value): JSX.Element => {
        const current = selected[attribute]
        const classes = Array.isArray(current) ? current : []
        const pressed = attribute === 'class' ? classes.includes(value) : current === value
        return (
            <Button
                size="sm"
                variant={pressed ? 'primary' : 'default'}
                aria-pressed={pressed}
                className="max-w-full h-auto whitespace-normal wrap-anywhere font-mono"
                onClick={(event) => {
                    event.stopPropagation()
                    const next =
                        attribute === 'class'
                            ? pressed
                                ? classes.filter((item) => item !== value)
                                : [...classes, value]
                            : pressed
                              ? undefined
                              : value
                    onChange({ ...selected, [attribute]: next })
                }}
            >
                {label}
            </Button>
        )
    }

    return (
        <div className="whitespace-pre-wrap wrap-anywhere">
            {'  '.repeat(depth)}&lt;{part('tag', element.tag_name)}
            {element.attr_id && part('id', element.attr_id, `id="${element.attr_id}"`)}
            {Object.entries(element.attributes ?? {}).map(([key, value]) => {
                const name = key.replace(/^attr__/, '')
                if (name === 'style' || name === 'value' || (name === 'id' && element.attr_id)) {
                    return null
                }

                if (!value) {
                    return <span key={key}>{` ${name}=""`}</span>
                }

                const parts = name === 'class' ? value.split(/\s+/).filter(Boolean) : [value]
                return (
                    <Fragment key={key}>
                        {' '}
                        {name}="
                        {parts.map((item, index) => (
                            <Fragment key={index}>
                                {index > 0 && ' '}
                                {part(name, item)}
                            </Fragment>
                        ))}
                        "
                    </Fragment>
                )
            })}
            &gt;{element.text}
        </div>
    )
}
