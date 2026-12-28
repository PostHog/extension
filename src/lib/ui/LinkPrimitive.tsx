import { type AnchorHTMLAttributes, forwardRef } from 'react'

export interface LinkPrimitiveProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'target' | 'rel'> {
    to: string
    target: '_blank'
}

function isWebUrl(url: string): boolean {
    try {
        return ['http:', 'https:'].includes(new URL(url).protocol)
    } catch {
        return false
    }
}

/** An unstyled external link, for the `render` prop of a styled quill control. */
export const LinkPrimitive = forwardRef<HTMLAnchorElement, LinkPrimitiveProps>(function LinkPrimitive(
    { to, children, ...props },
    ref
) {
    return (
        <a ref={ref} {...props} href={isWebUrl(to) ? to : undefined} rel="noopener noreferrer">
            {children}
        </a>
    )
})
