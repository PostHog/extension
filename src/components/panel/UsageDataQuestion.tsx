import { useActions, useValues } from 'kea'

import { Button, Callout, CalloutActions, CalloutContent, CalloutDescription, CalloutTitle } from '@posthog/quill'

import { usageDataConsentLogic } from '~/logics/panel/usageDataConsentLogic'

import { USAGE_DATA_DESCRIPTION } from './usageDataCopy'

/** Asks once for usage data. Only Safari shows it, because Chrome's store and Firefox cover it. The tools work before and after any answer. */
export function UsageDataQuestion(): JSX.Element | null {
    const { answer } = useValues(usageDataConsentLogic)
    const { answerUsageData } = useActions(usageDataConsentLogic)

    if (answer !== 'unanswered') {
        return null
    }

    return (
        <Callout data-attr="toolbar-extension-usage-data-question">
            <CalloutContent>
                <CalloutTitle>Share usage data?</CalloutTitle>
                <CalloutDescription>
                    {USAGE_DATA_DESCRIPTION} The tools work either way. You can change this in the settings below.
                </CalloutDescription>
            </CalloutContent>
            <CalloutActions>
                <Button
                    variant="outline"
                    onClick={() => answerUsageData(false)}
                    data-attr="toolbar-extension-decline-usage-data"
                >
                    Don't share
                </Button>
                <Button
                    variant="outline"
                    onClick={() => answerUsageData(true)}
                    data-attr="toolbar-extension-allow-usage-data"
                >
                    Share
                </Button>
            </CalloutActions>
        </Callout>
    )
}
