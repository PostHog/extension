import { useActions, useValues } from 'kea'

import { IconExternal } from '@posthog/icons'
import { Button, Text } from '@posthog/quill'

import { panelLogic } from './panelLogic'

/** Lists the project's authorized URLs, so the user can open a page the tools run on. */
export function AuthorizedUrlLinks(): JSX.Element | null {
    const { openableAuthorizedUrls, projectName } = useValues(panelLogic)
    const { openAuthorizedUrl } = useActions(panelLogic)

    if (openableAuthorizedUrls.length === 0) {
        return null
    }

    return (
        <div className="flex flex-col gap-1">
            <Text size="xs" weight="semibold" variant="muted" className="m-0">
                Authorized URLs for {projectName}
            </Text>
            <ul className="flex flex-col gap-px m-0 p-0 list-none">
                {openableAuthorizedUrls.map((url) => (
                    <li key={url}>
                        <Button
                            size="row"
                            left
                            onClick={() => openAuthorizedUrl(url)}
                            tooltip="Open in a new tab"
                            data-attr="open-authorized-url"
                        >
                            <span className="flex-1 truncate text-left">{url}</span>
                            <IconExternal />
                        </Button>
                    </li>
                ))}
            </ul>
        </div>
    )
}
