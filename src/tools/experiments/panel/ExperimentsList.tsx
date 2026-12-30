import { useActions, useValues } from 'kea'

import { urls } from '~/lib/urls'
import { EntityList } from '~/panel/EntityList'
import { panelLogic } from '~/panel/panelLogic'

import { panelExperimentsLogic } from './panelExperimentsLogic'
import { WebExperimentsDisabledNotice } from './WebExperimentsDisabledNotice'

export function ExperimentsList(): JSX.Element {
    const { experimentsState, filteredExperiments, searchTerm } = useValues(panelExperimentsLogic)
    const { setSearchTerm, selectExperiment } = useActions(panelExperimentsLogic)
    const { projectUrl } = useValues(panelLogic)
    const saveResult = experimentsState?.saveResult

    return (
        <EntityList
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
                search: 'experiments-search',
                row: 'experiment-row',
                create: 'new-experiment',
                openSaved: 'open-saved-experiment',
            }}
        />
    )
}
