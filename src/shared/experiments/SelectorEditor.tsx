import { useContext, useEffect, useState } from 'react'

import { IconPencil } from '@posthog/icons'
import { Button, Input } from '@posthog/quill'

import { SelectorCountContext } from '~/shared/actions/SelectorCountContext'
import { useWebExperimentEditor } from '~/shared/experiments/webExperimentEditorContext'
import { ToolbarDialog } from '~/shared/ToolbarDialog'

interface SelectorEditorProps {
    selector: string | null
    variant: string
    transformIndex: number
}

export function SelectorEditor({ selector, variant, transformIndex }: SelectorEditorProps): JSX.Element {
    const { setTransformationSelector } = useWebExperimentEditor()
    const counter = useContext(SelectorCountContext)

    const [editSelectorOpen, setEditSelectorOpen] = useState(false)
    const [editSelectorValue, setEditSelectorValue] = useState('')

    useEffect(() => {
        if (editSelectorOpen && editSelectorValue) {
            counter.request(editSelectorValue)
        }
    }, [editSelectorOpen, editSelectorValue, counter])
    // posthog-js applies web experiments with document.querySelectorAll, which skips shadow roots.
    const isValidSelector = !!editSelectorValue && !!counter.count(editSelectorValue, 'document')

    return (
        <>
            <Button
                size="icon"
                aria-label="Edit selector"
                tooltip="Edit selector"
                onClick={(e) => {
                    e.stopPropagation()
                    setEditSelectorValue(selector ?? '')
                    setEditSelectorOpen(true)
                }}
            >
                <IconPencil />
            </Button>
            <ToolbarDialog
                open={editSelectorOpen}
                onClose={() => setEditSelectorOpen(false)}
                title="Edit selector"
                footer={
                    <>
                        <Button variant="outline" onClick={() => setEditSelectorOpen(false)}>
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            onClick={() => {
                                setEditSelectorOpen(false)
                                setTransformationSelector(variant, transformIndex, editSelectorValue)
                            }}
                            disabledReason={
                                isValidSelector ? null : 'Please enter a valid selector. Element not found on page.'
                            }
                        >
                            Save
                        </Button>
                    </>
                }
            >
                <Input
                    aria-label="Selector"
                    value={editSelectorValue}
                    onChange={(event) => setEditSelectorValue(event.target.value)}
                />
            </ToolbarDialog>
        </>
    )
}
