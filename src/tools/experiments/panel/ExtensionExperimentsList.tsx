import { useActions, useValues } from 'kea'

import { urls } from '~/lib/urls'
import { ExtensionEntityList } from '~/panel/ExtensionEntityList'
import { extensionPanelLogic } from '~/panel/extensionPanelLogic'

import { extensionExperimentsLogic } from './extensionExperimentsLogic'
import { WebExperimentsDisabledNotice } from './WebExperimentsDisabledNotice'

export function ExtensionExperimentsList(): JSX.Element {
    const { experimentsState, filteredExperiments, searchTerm } = useValues(extensionExperimentsLogic)
    const { setSearchTerm, selectExperiment } = useActions(extensionExperimentsLogic)
    const { projectUrl } = useValues(extensionPanelLogic)
    const saveResult = experimentsState?.saveResult

    return (
        <ExtensionEntityList
            noun="experiment"
            pluralNoun="experiments"
            items={experimentsState ? filteredExperiments : null}
            loading={!!experimentsState?.loading}
            searchTerm={searchTerm}
            onSearch={setSearchTerm}
            onSelect={selectExperiment}
            onCreate={() => selectExperiment('new')}
            saved={
                saveResult?.status === 'saved'
                    ? { name: saveResult.name, url: projectUrl(urls.experiment(saveResult.experimentId)) }
                    : null
            }
            viewAllUrl={projectUrl(urls.experiments())}
            emptyText="This project has no web experiments yet."
            notice={experimentsState?.webExperimentsDisabled && <WebExperimentsDisabledNotice />}
            dataAttrs={{
                search: 'toolbar-extension-experiments-search',
                row: 'toolbar-extension-experiment-row',
                create: 'toolbar-extension-new-experiment',
                openSaved: 'toolbar-extension-open-saved-experiment',
            }}
        />
    )
}
