import { Fragment, type ReactNode } from 'react'

import { Button } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'

/** Renders the line breaks, inline code and links that the definitions write as Markdown. */
export function transformDescription(description: string): ReactNode {
    if (!description.includes('\n') && !description.includes('`') && !description.includes('[')) {
        return description
    }

    const parts = description.split(/(\[.*?\]\(.*?\)|`[^`]+`|\n)/)
    return (
        <span>
            {parts.map((part, i) => {
                if (part === '\n') {
                    return <br key={i} />
                }

                if (part.startsWith('`') && part.endsWith('`')) {
                    return <code key={i}>{part.slice(1, -1)}</code>
                }

                const linkMatch = part.match(/\[(.*?)\]\((.*?)\)/)
                if (linkMatch) {
                    const [, text, url] = linkMatch
                    return (
                        <Button
                            key={i}
                            variant="link"
                            size="inline"
                            nativeButton={false}
                            render={<LinkPrimitive to={url} target="_blank" />}
                        >
                            {text}
                        </Button>
                    )
                }

                return <Fragment key={i}>{part}</Fragment>
            })}
        </span>
    )
}
