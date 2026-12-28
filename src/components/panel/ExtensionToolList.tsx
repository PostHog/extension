import { useActions } from 'kea'

import { IconChevronRight } from '@posthog/icons'
import { Button, Card, Text } from '@posthog/quill'

import { extensionPageToolbarConnectionLogic } from '~/logics/panel/extensionPageToolbarConnectionLogic'

import { PAGE_TOOLS } from './extensionPageTools'
import { usePageToolDisabledReason } from './usePageToolDisabledReason'

/** The panel's home, shown while no tool is open: every page tool and what it does. */
export function ExtensionToolList(): JSX.Element {
    const { setMode } = useActions(extensionPageToolbarConnectionLogic)
    const disabledReason = usePageToolDisabledReason()

    return (
        <Card className="gap-0 p-1">
            <ul aria-label="Page tools" className="m-0 flex list-none flex-col p-0">
                {PAGE_TOOLS.map((tool) => (
                    <li key={tool.mode}>
                        <Button
                            left
                            className="h-auto w-full gap-3 px-2.5 py-2 whitespace-normal"
                            disabledReason={disabledReason(tool)}
                            onClick={() => setMode(tool.mode)}
                            data-attr={`toolbar-extension-mode-${tool.mode}`}
                        >
                            <span className="flex text-lg text-muted-foreground [&>svg]:size-5" aria-hidden>
                                {tool.icon}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col text-left">
                                <Text size="sm" weight="semibold" render={<span />}>
                                    {tool.label}
                                </Text>
                                <Text size="xs" variant="muted" render={<span />}>
                                    {tool.description}
                                </Text>
                            </span>
                            <IconChevronRight className="shrink-0 text-muted-foreground" />
                        </Button>
                    </li>
                ))}
            </ul>
        </Card>
    )
}
