import { useActions, useValues } from 'kea'

import { IconPerson, IconRefresh } from '@posthog/icons'
import {
    Button,
    Callout,
    CalloutClose,
    CalloutContent,
    CalloutDescription,
    CalloutIcon,
    Card,
    Input,
} from '@posthog/quill'

import { ExtensionToolLoading } from '~/components/panel/ExtensionToolLoading'
import { NoPagePosthogBanner } from '~/components/panel/NoPagePosthogBanner'
import { extensionFlagsLogic } from '~/logics/panel/extensionFlagsLogic'
import { extensionPanelLogic } from '~/logics/panel/extensionPanelLogic'
import { FeatureFlagRow } from '~/shared/flags/FeatureFlagRow'
import { FlagCompareButton } from '~/shared/flags/FlagCompareButton'
import type { FlagComparisonFailureReason } from '~/shared/flags/flagComparisonLogic'
import { urls } from '~/shared/urls'

import { ExtensionFlagComparison } from './ExtensionFlagComparison'

function ComparisonError({
    reason,
    onClose,
}: {
    reason: FlagComparisonFailureReason
    onClose: () => void
}): JSX.Element {
    const info = reason === 'overrides_changed' || reason === 'capture_still_running'
    const message =
        reason === 'overrides_changed'
            ? 'The comparison stopped because the flag overrides changed. Start it again to compare.'
            : reason === 'capture_still_running'
              ? 'The last capture is still finishing. Try again in a few seconds.'
              : reason === 'captures_too_large'
                ? 'The page is too long to show its comparison here. Try a shorter page, or a flag with fewer variants.'
                : "Couldn't capture the page. Images or fonts from other sites can block the capture. Try again on a page without them."
    return (
        <Callout tone={info ? 'info' : 'destructive'} role={info ? 'status' : 'alert'}>
            <CalloutIcon />
            <CalloutContent>
                <CalloutDescription>{message}</CalloutDescription>
            </CalloutContent>
            <CalloutClose onClick={onClose} />
        </Callout>
    )
}

export function ExtensionFlagsMenu(): JSX.Element {
    const {
        flagsState,
        filteredFlags,
        searchTerm,
        mutationDisabledReason,
        impersonationOpen,
        draftDistinctId,
        draftPayloads,
        flagComparison,
        comparingFlagKey,
        comparisonError,
    } = useValues(extensionFlagsLogic)
    const { projectUrl } = useValues(extensionPanelLogic)
    const {
        setFlagOverride,
        removeFlagOverride,
        openPayloadEditor,
        closePayloadEditor,
        setDraftPayload,
        savePayload,
        setSearchTerm,
        clearOverrides,
        reloadFlags,
        setImpersonationOpen,
        setDraftDistinctId,
        impersonate,
        clearImpersonation,
        compareFlag,
        closeComparison,
    } = useActions(extensionFlagsLogic)

    if (!flagsState) {
        return <ExtensionToolLoading />
    }

    if (flagComparison) {
        return <ExtensionFlagComparison />
    }

    const { available, loading, countFlagsOverridden, impersonatedDistinctId, mutationError } = flagsState
    const submitDistinctId = (): void => {
        if (draftDistinctId.trim()) {
            impersonate(draftDistinctId.trim())
        }
    }

    return (
        <div className="flex flex-col gap-2">
            {!available && (
                <NoPagePosthogBanner consequence="the extension can't override its flags. The list shows the values PostHog evaluates for you." />
            )}
            {mutationError && (
                <Callout tone="destructive" role="alert">
                    <CalloutIcon />
                    <CalloutContent>
                        <CalloutDescription>
                            Couldn't change the flags on this page: {mutationError} Reload the page and try again.
                        </CalloutDescription>
                    </CalloutContent>
                </Callout>
            )}
            {comparisonError && <ComparisonError reason={comparisonError} onClose={closeComparison} />}
            <div className="flex items-center gap-1">
                <Input
                    className="flex-1 min-w-0"
                    type="search"
                    size="sm"
                    aria-label="Search flags"
                    placeholder="Search flags"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.currentTarget.value)}
                    data-attr="toolbar-extension-flags-search"
                />
                <Button
                    size="icon-sm"
                    aria-label="Load the flags again"
                    tooltip="Load the flags again"
                    onClick={reloadFlags}
                    data-attr="toolbar-extension-flags-reload"
                >
                    <IconRefresh />
                </Button>
                <Button
                    size="icon-sm"
                    aria-label="See the flags of another person, by distinct ID"
                    aria-expanded={impersonationOpen || !!impersonatedDistinctId}
                    variant={impersonatedDistinctId ? 'primary' : 'outline'}
                    tooltip="See the flags of another person, by distinct ID"
                    disabledReason={available ? null : 'This page has no posthog-js to override'}
                    onClick={() => setImpersonationOpen(!impersonationOpen)}
                    data-attr="toolbar-extension-flags-impersonate"
                >
                    <IconPerson />
                </Button>
            </div>
            {impersonatedDistinctId ? (
                <div className="flex items-center gap-2 text-xs">
                    <span className="flex-1 truncate">
                        Viewing as{' '}
                        <strong className="ph-no-capture" translate="no">
                            {impersonatedDistinctId}
                        </strong>
                    </span>
                    <Button size="sm" variant="outline" onClick={clearImpersonation}>
                        Clear
                    </Button>
                </div>
            ) : impersonationOpen ? (
                <div className="flex items-center gap-1">
                    <Input
                        className="flex-1 min-w-0"
                        size="sm"
                        aria-label="Distinct ID"
                        placeholder="Distinct ID"
                        value={draftDistinctId}
                        onChange={(event) => setDraftDistinctId(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing && !comparingFlagKey) {
                                event.preventDefault()
                                submitDistinctId()
                            }
                        }}
                    />
                    <Button
                        size="sm"
                        variant="outline"
                        disabledReason={
                            comparingFlagKey
                                ? 'Wait for the comparison to finish'
                                : draftDistinctId.trim()
                                  ? null
                                  : 'Enter a distinct ID'
                        }
                        onClick={submitDistinctId}
                    >
                        Load
                    </Button>
                </div>
            ) : null}
            {filteredFlags.length > 0 ? (
                <Card className="gap-0 divide-y divide-border p-0">
                    {filteredFlags.map((flag) => (
                        <FeatureFlagRow
                            key={flag.key}
                            flag={flag}
                            flagUrl={projectUrl(flag.id ? urls.featureFlag(flag.id) : urls.featureFlags())}
                            payloadDraft={draftPayloads[flag.key] ?? null}
                            payloadError={flagsState.payloadErrors[flag.key] ?? null}
                            disabledReason={mutationDisabledReason}
                            onSetOverride={(value) => setFlagOverride(flag.key, value)}
                            onRemoveOverride={() => removeFlagOverride(flag.key)}
                            onOpenPayloadEditor={(initialDraft) => openPayloadEditor(flag.key, initialDraft)}
                            onPayloadDraftChange={(draft) => setDraftPayload(flag.key, draft)}
                            onSavePayload={() => savePayload(flag.key)}
                            onClosePayloadEditor={() => closePayloadEditor(flag.key)}
                            actions={
                                <FlagCompareButton
                                    comparing={comparingFlagKey === flag.key}
                                    disabledReason={mutationDisabledReason}
                                    onCompare={() => compareFlag(flag)}
                                    dataAttr="toolbar-extension-flag-compare"
                                />
                            }
                            dataAttrPrefix="toolbar-extension-flag"
                        />
                    ))}
                </Card>
            ) : loading ? (
                <ExtensionToolLoading />
            ) : (
                <div className="p-2 text-xs text-muted-foreground">
                    {searchTerm ? 'No flags match your search.' : 'This project has no feature flags.'}
                </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Overrides apply only to this browser.</span>
                <Button
                    size="sm"
                    variant="outline"
                    disabledReason={
                        countFlagsOverridden === 0 ? 'No overrides to clear' : (mutationDisabledReason ?? null)
                    }
                    onClick={clearOverrides}
                    data-attr="toolbar-extension-flags-clear-overrides"
                >
                    Clear overrides
                </Button>
            </div>
        </div>
    )
}
