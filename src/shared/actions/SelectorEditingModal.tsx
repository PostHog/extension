import { useActions, useValues } from 'kea'
import { useId } from 'react'

import { Button, Callout, CalloutContent, CalloutDescription, Text } from '@posthog/quill'

import { htmlElementsDisplayLogic } from '~/lib/components/HTMLElementsDisplay/htmlElementsDisplayLogic'
import { ToolbarDialog } from '~/shared/ToolbarDialog'
import { ElementType } from '~/types'

import { SelectorCount } from './SelectorCount'
import { SelectorElement } from './SelectorElement'

interface SelectorEditingModalProps {
    isOpen: boolean
    setIsOpen: (open: boolean) => void
    activeElementChain: ElementType[]
    onChange?: (selector: string | null) => void
    startingSelector?: string | null
    /** Pass false where the modal doesn't render in the page whose elements it edits. */
    checkUniqueness?: boolean
}

export function SelectorEditingModal({ isOpen, ...props }: SelectorEditingModalProps): JSX.Element | null {
    return isOpen ? <SelectorDialog {...props} /> : null
}

function SelectorDialog({
    setIsOpen,
    activeElementChain,
    onChange,
    startingSelector,
    checkUniqueness = true,
}: Omit<SelectorEditingModalProps, 'isOpen'>): JSX.Element {
    const key = useId()
    const logic = htmlElementsDisplayLogic({
        key,
        providedElements: activeElementChain,
        startingSelector: startingSelector ?? undefined,
        checkUniqueness,
    })
    const {
        parsedSelectors,
        chosenSelector,
        chosenSelectorMatchCount,
        messageStatus,
        elementsToShowDepth,
        parsedElements,
    } = useValues(logic)
    const { setParsedSelectors, showAdditionalElements } = useActions(logic)
    const hasSelector = chosenSelector !== 'no selectors chosen'

    return (
        <ToolbarDialog
            open
            onClose={() => setIsOpen(false)}
            title="Edit the selector"
            description="Click on elements and their attributes to build a selector"
            size="wide"
            footer={
                <>
                    <Button variant="outline" onClick={() => setIsOpen(false)}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        onClick={(event) => {
                            event.stopPropagation()
                            onChange?.(hasSelector ? chosenSelector : null)
                            setIsOpen(false)
                        }}
                    >
                        Apply
                    </Button>
                </>
            }
        >
            {parsedElements.length ? (
                <div className="flex min-w-0 flex-col gap-2">
                    <code className="select-text rounded-sm border border-border bg-muted p-2 text-xs wrap-anywhere">
                        {chosenSelector}
                    </code>
                    {checkUniqueness ? (
                        <Callout tone={messageStatus} role="status">
                            <CalloutContent>
                                <CalloutDescription>
                                    {chosenSelectorMatchCount === null
                                        ? 'Choose parts of the HTML below to build a selector'
                                        : `Matches: ${chosenSelectorMatchCount} elements in the page`}
                                </CalloutDescription>
                            </CalloutContent>
                        </Callout>
                    ) : hasSelector ? (
                        <SelectorCount selector={chosenSelector} />
                    ) : null}
                    {elementsToShowDepth > 0 && (
                        <Button
                            variant="outline"
                            data-attr="elements-display-show-more-of-chain"
                            onClick={showAdditionalElements}
                        >
                            {`Show ${Math.min(3, elementsToShowDepth)} more parent${elementsToShowDepth > 1 ? 's' : ''} (${elementsToShowDepth} hidden)`}
                        </Button>
                    )}
                    <div className="flex flex-col gap-1 rounded-sm border border-border p-2 font-mono text-xs">
                        {parsedElements.map((element, index) => {
                            const position = index + elementsToShowDepth
                            return (
                                <SelectorElement
                                    key={position}
                                    element={element}
                                    depth={index}
                                    selected={parsedSelectors[position] ?? {}}
                                    onChange={(selection) =>
                                        setParsedSelectors({ ...parsedSelectors, [position]: selection })
                                    }
                                />
                            )
                        })}
                        {parsedElements
                            .slice()
                            .reverse()
                            .map(({ tag_name }, index) => (
                                <span
                                    key={index}
                                    className="whitespace-pre-wrap wrap-anywhere"
                                >{`${'  '.repeat(parsedElements.length - index - 1)}</${tag_name}>`}</span>
                            ))}
                    </div>
                </div>
            ) : (
                <Text size="xs" variant="muted" className="m-0">
                    No elements to display
                </Text>
            )}
        </ToolbarDialog>
    )
}
