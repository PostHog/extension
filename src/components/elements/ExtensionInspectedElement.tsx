import { useActions, useValues } from 'kea'

import { IconPlus, IconX } from '@posthog/icons'
import { Button, Heading, Text } from '@posthog/quill'

import { LinkPrimitive } from '~/lib/ui/LinkPrimitive'
import { extensionActionsLogic } from '~/logics/panel/extensionActionsLogic'
import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { ElementClickStats } from '~/shared/elements/ElementClickStats'
import { SelectorQualityWarning } from '~/shared/elements/SelectorQualityWarning'
import { urls } from '~/shared/urls'

export function ExtensionInspectedElement(): JSX.Element | null {
    const { inspect, heatmap } = useValues(extensionPageToolbarConnectionLogic)
    const { sendCommand } = useActions(extensionPageToolbarConnectionLogic)
    const { newAction } = useActions(extensionActionsLogic)
    const { projectUrl } = useValues(extensionPanelLogic)
    const element = inspect?.element
    if (!element) {
        return null
    }
    const { actionStep, stats, actions } = element

    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-md border border-border p-2 text-xs">
            <div className="flex items-start gap-1">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Heading size="sm">{inspect.isSelected ? 'Selected element' : 'Hovered element'}</Heading>
                    <code className="break-all" translate="no">
                        {actionStep?.selector || `<${element.tagName}>`}
                    </code>
                    {actionStep?.text && (
                        <Text size="xs" variant="muted" className="truncate">
                            Text: {actionStep.text}
                        </Text>
                    )}
                    {actionStep?.href && (
                        <Text size="xs" variant="muted" className="truncate" translate="no">
                            Link: {actionStep.href}
                        </Text>
                    )}
                    <SelectorQualityWarning selector={actionStep?.selector} compact />
                </div>
                {inspect.isSelected && (
                    <Button
                        size="icon-xs"
                        aria-label="Clear the selection"
                        tooltip="Clear the selection"
                        onClick={() => sendCommand({ tool: 'inspect', command: { type: 'clear-selected-element' } })}
                        data-attr="toolbar-extension-clear-inspected-element"
                    >
                        <IconX />
                    </Button>
                )}
            </div>
            {stats && <ElementClickStats {...stats} totalCount={heatmap?.clickCount ?? 0} />}
            <div className="flex min-w-0 flex-col gap-1">
                <Heading size="sm">Actions ({actions.length})</Heading>
                {actions.length === 0 ? (
                    <Text variant="muted" size="xs">
                        No actions include this element.
                    </Text>
                ) : (
                    actions.map((action) => (
                        <Button
                            left
                            size="row"
                            variant="link"
                            key={action.id}
                            nativeButton={false}
                            render={<LinkPrimitive to={projectUrl(urls.action(action.id))} target="_blank" />}
                        >
                            <span className="truncate">{action.name || `Action ${action.id}`}</span>
                        </Button>
                    ))
                )}
            </div>
            {inspect.isSelected && (
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => newAction(true)}
                    data-attr="toolbar-extension-create-action-from-element"
                >
                    <IconPlus />
                    Create action from this element
                </Button>
            )}
        </div>
    )
}
