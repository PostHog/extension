import { useActions, useValues } from 'kea'

import { urls } from '~/lib/urls'
import { EntityList } from '~/panel/EntityList'
import { panelLogic } from '~/panel/panelLogic'

import { panelActionsLogic } from './panelActionsLogic'

export function ActionsList(): JSX.Element {
    const { actionsState, filteredActions, searchTerm } = useValues(panelActionsLogic)
    const { setSearchTerm, selectAction, newAction } = useActions(panelActionsLogic)
    const { projectUrl } = useValues(panelLogic)
    const saveResult = actionsState?.saveResult

    return (
        <EntityList
            noun="action"
            pluralNoun="actions"
            items={actionsState ? filteredActions : null}
            loading={!!actionsState?.allActionsLoading}
            searchTerm={searchTerm}
            onSearch={setSearchTerm}
            onSelect={selectAction}
            onCreate={() => newAction(false)}
            saved={
                saveResult?.status === 'saved'
                    ? { name: saveResult.name, url: projectUrl(urls.action(saveResult.actionId)) }
                    : null
            }
            viewAllUrl={projectUrl(urls.actions())}
            emptyText="This project has no actions yet."
            hint="The page highlights the elements your actions match. Pick an action to edit it."
            dataAttrs={{
                search: 'actions-search',
                row: 'action-row',
                create: 'new-action',
                openSaved: 'open-saved-action',
            }}
        />
    )
}
