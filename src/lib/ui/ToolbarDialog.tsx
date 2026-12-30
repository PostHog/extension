import { ComponentProps, ReactNode } from 'react'

import {
    Dialog,
    DialogBody,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@posthog/quill'

interface ToolbarDialogProps {
    open: boolean
    onClose: () => void
    title: ReactNode
    description?: ReactNode
    footer?: ReactNode
    children: ReactNode
    className?: string
    size?: 'wide' | 'full'
    initialFocus?: ComponentProps<typeof DialogContent>['initialFocus']
    disablePointerDismissal?: boolean
    busy?: boolean
}

export function ToolbarDialog({
    open,
    onClose,
    title,
    description,
    footer,
    children,
    className,
    size,
    initialFocus,
    disablePointerDismissal,
    busy,
}: ToolbarDialogProps): JSX.Element {
    return (
        <Dialog
            open={open}
            modal="trap-focus"
            disablePointerDismissal={disablePointerDismissal || busy}
            onOpenChange={(nextOpen) => {
                if (!nextOpen && !busy) {
                    onClose()
                }
            }}
        >
            <DialogContent className={className} size={size} initialFocus={initialFocus} showCloseButton={!busy}>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    {description && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                <DialogBody>{children}</DialogBody>
                {footer && <DialogFooter>{footer}</DialogFooter>}
            </DialogContent>
        </Dialog>
    )
}
