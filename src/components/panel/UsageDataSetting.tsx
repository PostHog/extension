import { useActions, useValues } from 'kea'

import { Switch } from '@posthog/quill'

import { usageDataConsentLogic } from '~/logics/panel/usageDataConsentLogic'

import { USAGE_DATA_DESCRIPTION } from './usageDataCopy'

/** Only Safari shows it, because the other browsers don't ask in the panel. */
export function UsageDataSetting(): JSX.Element | null {
    const { answer } = useValues(usageDataConsentLogic)
    const { answerUsageData } = useActions(usageDataConsentLogic)

    if (answer === undefined) {
        return null
    }

    return (
        <div className="flex flex-col gap-1">
            <Switch
                checked={answer === true}
                onCheckedChange={answerUsageData}
                data-attr="toolbar-extension-usage-data"
            >
                Share usage data
            </Switch>
            <p className="m-0 text-xs text-muted-foreground">{USAGE_DATA_DESCRIPTION}</p>
        </div>
    )
}
