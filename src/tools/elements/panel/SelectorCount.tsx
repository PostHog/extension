import { useContext, useEffect, useMemo } from 'react'

import { Text } from '@posthog/quill'

import { pluralize } from '~/lib/utils/strings'
import { SelectorCountContext } from '~/tools/elements/SelectorCountContext'

interface SelectorCountProps {
    selector: string | null
}

export function SelectorCount({ selector }: SelectorCountProps): JSX.Element | null {
    const counter = useContext(SelectorCountContext)

    useEffect(() => {
        if (selector) {
            counter.request(selector)
        }
    }, [counter, selector])

    const count = useMemo(() => (selector ? counter.count(selector) : 0), [counter, selector])

    if (selector === null || count === undefined) {
        return null
    }

    return (
        <Text size="xs" variant={count === null ? 'destructive' : 'muted'} className="m-0">
            {count === null ? 'Invalid selector' : `Matches ${pluralize(count, 'element')}`}
        </Text>
    )
}
