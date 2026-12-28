import { Heading, Text } from '@posthog/quill'

import type { PageToolDefinition } from './extensionPageTools'

export function ExtensionToolHint({ tool }: { tool: PageToolDefinition | null }): JSX.Element {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 text-center" aria-live="polite">
            {tool ? (
                <>
                    <span data-quill className="text-2xl text-muted-foreground" aria-hidden>
                        {tool.icon}
                    </span>
                    <Heading size="sm" className="m-0">
                        {tool.label}
                    </Heading>
                    <Text size="xs" variant="muted" className="m-0">
                        {tool.description}
                    </Text>
                </>
            ) : (
                <Text size="xs" variant="muted" className="m-0">
                    Hover a tool to see what it does
                </Text>
            )}
        </div>
    )
}
