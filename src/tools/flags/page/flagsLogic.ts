import { MakeLogicType, actions, connect, kea, listeners, path, reducers, selectors } from 'kea'
import { loaders } from 'kea-loaders'
import type { PostHog } from 'posthog-js'

import { ANALYTICS_EVENTS } from '~/lib/analyticsEvents'
import { api } from '~/lib/api'
import { captureException, internalPosthog } from '~/lib/internalPosthog'
import { logger } from '~/lib/logger'
import { sessionLogic } from '~/lib/sessionLogic'
import { createFuse } from '~/lib/utils/fuseSearch'
import { permanentlyMount } from '~/lib/utils/kea-logic-builders'
import { CombinedFeatureFlagAndValueType } from '~/types'

export type PayloadOverrides = Record<string, any>

export interface FlagWithOverrides extends CombinedFeatureFlagAndValueType {
    currentValue: boolean | string
    hasOverride: boolean
    hasVariants: boolean
    payloadOverride: PayloadOverrides[string]
}

type EvaluationReasonsResponse = Record<
    string,
    { value: boolean | string; evaluation: { reason: string; condition_index: number | null } }
>

export interface flagsLogicValues {
    posthog: PostHog | null // sessionLogic
    countFlagsOverridden: number
    draftDistinctId: string
    draftPayloads: Record<string, string>
    filteredFlags: FlagWithOverrides[]
    impersonatedDistinctId: string | null
    impersonatedFlagValues: Record<string, boolean | string> | null
    impersonationOpen: boolean
    localOverrides: Record<string, boolean | string>
    openPayloadEditors: Record<string, boolean>
    payloadErrors: Record<string, string | null>
    payloadOverrides: PayloadOverrides
    posthogClientFlagValues: Record<string, boolean | string>
    searchTerm: string
    userFlags: CombinedFeatureFlagAndValueType[]
    userFlagsLoading: boolean
    userFlagsWithOverrideInfo: FlagWithOverrides[]
}

export interface flagsLogicActions {
    tokenExpired: () => {
        value: true
    } // sessionLogic
    checkLocalOverrides: () => {
        value: true
    }
    clearAllOverrides: () => {
        value: true
    }
    clearImpersonation: () => {
        value: true
    }
    deleteOverriddenUserFlag: (flagKey: string) => {
        flagKey: string
    }
    getUserFlags: () => {
        value: true
    }
    getUserFlagsFailure: (
        error: string,
        errorObject?: any
    ) => {
        error: string
        errorObject?: any
    }
    getUserFlagsSuccess: (
        userFlags: CombinedFeatureFlagAndValueType[],
        payload?: {
            value: true
        }
    ) => {
        userFlags: CombinedFeatureFlagAndValueType[]
        payload?: {
            value: true
        }
    }
    loadFlagsForDistinctId: (distinctId: string) => {
        distinctId: string
    }
    savePayloadOverride: (flagKey: string) => {
        flagKey: string
    }
    setDraftDistinctId: (draftDistinctId: string) => {
        draftDistinctId: string
    }
    setDraftPayload: (
        flagKey: string,
        draftPayload: string
    ) => {
        draftPayload: string
        flagKey: string
    }
    setFeatureFlagValueFromPostHogClient: (
        flags: string[],
        variants: Record<string, boolean | string>
    ) => {
        flags: string[]
        variants: Record<string, boolean | string>
    }
    setImpersonatedFlagValues: (flagValues: Record<string, boolean | string>) => {
        flagValues: Record<string, boolean | string>
    }
    setImpersonationOpen: (isOpen: boolean) => {
        isOpen: boolean
    }
    setOverriddenUserFlag: (
        flagKey: string,
        overrideValue: boolean | string,
        payloadOverride?: PayloadOverrides
    ) => {
        flagKey: string
        overrideValue: boolean | string
        payloadOverride: PayloadOverrides | undefined
    }
    setPayloadEditorOpen: (
        flagKey: string,
        isOpen: boolean
    ) => {
        flagKey: string
        isOpen: boolean
    }
    setPayloadError: (
        flagKey: string,
        error: string | null
    ) => {
        error: string | null
        flagKey: string
    }
    setPayloadOverride: (
        flagKey: string,
        payload: any
    ) => {
        flagKey: string
        payload: any
    }
    setSearchTerm: (searchTerm: string) => {
        searchTerm: string
    }
    storeLocalOverrides: (localOverrides: Record<string, boolean | string>) => {
        localOverrides: Record<string, boolean | string>
    }
}

export interface flagsLogicMeta {
    __keaTypeGenInternalSelectorTypes: {
        userFlagsWithOverrideInfo: (
            userFlags: CombinedFeatureFlagAndValueType[],
            localOverrides: Record<string, boolean | string>,
            posthogClientFlagValues: Record<string, boolean | string>,
            payloadOverrides: PayloadOverrides,
            impersonatedFlagValues: Record<string, boolean | string> | null
        ) => FlagWithOverrides[]
        filteredFlags: (searchTerm: string, userFlagsWithOverrideInfo: FlagWithOverrides[]) => FlagWithOverrides[]
        countFlagsOverridden: (localOverrides: Record<string, boolean | string>) => number
    }
}

export type flagsLogicType = MakeLogicType<flagsLogicValues, flagsLogicActions, Record<string, any>, flagsLogicMeta>

export const flagsLogic = kea<flagsLogicType>([
    path(['toolbar', 'flags', 'flagsToolbarLogic']),
    connect(() => ({
        values: [sessionLogic, ['posthog']],
        actions: [sessionLogic, ['tokenExpired']],
    })),
    actions({
        getUserFlags: true,
        setFeatureFlagValueFromPostHogClient: (flags: string[], variants: Record<string, string | boolean>) => ({
            flags,
            variants,
        }),
        setOverriddenUserFlag: (
            flagKey: string,
            overrideValue: string | boolean,
            payloadOverride?: PayloadOverrides
        ) => ({
            flagKey,
            overrideValue,
            payloadOverride,
        }),
        setPayloadOverride: (flagKey: string, payload: any) => ({ flagKey, payload }),
        deleteOverriddenUserFlag: (flagKey: string) => ({ flagKey }),
        setSearchTerm: (searchTerm: string) => ({ searchTerm }),
        checkLocalOverrides: true,
        storeLocalOverrides: (localOverrides: Record<string, string | boolean>) => ({ localOverrides }),
        setDraftPayload: (flagKey: string, draftPayload: string) => ({ flagKey, draftPayload }),
        savePayloadOverride: (flagKey: string) => ({ flagKey }),
        setPayloadError: (flagKey: string, error: string | null) => ({ flagKey, error }),
        setPayloadEditorOpen: (flagKey: string, isOpen: boolean) => ({ flagKey, isOpen }),
        clearAllOverrides: true,
        // Impersonation: view flags as a different user
        loadFlagsForDistinctId: (distinctId: string) => ({ distinctId }),
        setImpersonatedFlagValues: (flagValues: Record<string, string | boolean>) => ({ flagValues }),
        clearImpersonation: true,
        setDraftDistinctId: (draftDistinctId: string) => ({ draftDistinctId }),
        setImpersonationOpen: (isOpen: boolean) => ({ isOpen }),
    }),
    loaders(({ values }) => ({
        userFlags: [
            [] as CombinedFeatureFlagAndValueType[],
            {
                getUserFlags: async (_, breakpoint) => {
                    const result = await api.featureFlags.myFlags(
                        { groups: getGroups(values.posthog) },
                        { context: 'load_user_flags' }
                    )

                    breakpoint()
                    if (!result.ok) {
                        return values.userFlags
                    }

                    return result.data
                },
            },
        ],
    })),
    reducers({
        localOverrides: [
            {} as Record<string, string | boolean>,
            {
                storeLocalOverrides: (_, { localOverrides }) => localOverrides,
            },
        ],
        searchTerm: [
            '',
            {
                setSearchTerm: (_, { searchTerm }) => searchTerm,
            },
        ],
        posthogClientFlagValues: [
            {} as Record<string, string | boolean>,
            {
                setFeatureFlagValueFromPostHogClient: (_, { variants }) => {
                    return variants
                },
            },
        ],
        payloadOverrides: [
            {} as PayloadOverrides,
            {
                setPayloadOverride: (state, { flagKey, payload }) => ({
                    ...state,
                    [flagKey]: payload,
                }),
                deleteOverriddenUserFlag: (state, { flagKey }) => {
                    const newState = { ...state }
                    delete newState[flagKey]
                    return newState
                },
            },
        ],
        draftPayloads: [
            {} as Record<string, string>,
            {
                setDraftPayload: (state, { flagKey, draftPayload }) => ({
                    ...state,
                    [flagKey]: draftPayload,
                }),
                deleteOverriddenUserFlag: (state, { flagKey }) => {
                    const newState = { ...state }
                    delete newState[flagKey]
                    return newState
                },
            },
        ],
        payloadErrors: [
            {} as Record<string, string | null>,
            {
                setPayloadError: (state, { flagKey, error }) => ({
                    ...state,
                    [flagKey]: error,
                }),
                setDraftPayload: (state, { flagKey }) => ({
                    ...state,
                    [flagKey]: null,
                }),
            },
        ],
        openPayloadEditors: [
            {} as Record<string, boolean>,
            {
                setPayloadEditorOpen: (state, { flagKey, isOpen }) => ({
                    ...state,
                    [flagKey]: isOpen,
                }),
                deleteOverriddenUserFlag: (state, { flagKey }) => {
                    const newState = { ...state }
                    delete newState[flagKey]
                    return newState
                },
            },
        ],
        impersonatedDistinctId: [
            null as string | null,
            {
                loadFlagsForDistinctId: (_, { distinctId }) => distinctId,
                clearImpersonation: () => null,
                clearAllOverrides: () => null,
            },
        ],
        impersonatedFlagValues: [
            null as Record<string, string | boolean> | null,
            {
                setImpersonatedFlagValues: (_, { flagValues }) => flagValues,
                clearImpersonation: () => null,
                clearAllOverrides: () => null,
            },
        ],
        draftDistinctId: [
            '',
            {
                setDraftDistinctId: (_, { draftDistinctId }) => draftDistinctId,
                loadFlagsForDistinctId: () => '',
            },
        ],
        impersonationOpen: [
            false,
            {
                setImpersonationOpen: (_, { isOpen }) => isOpen,
                clearImpersonation: () => false,
            },
        ],
    }),
    selectors({
        userFlagsWithOverrideInfo: [
            (s) => [
                s.userFlags,
                s.localOverrides,
                s.posthogClientFlagValues,
                s.payloadOverrides,
                s.impersonatedFlagValues,
            ],
            (
                userFlags: CombinedFeatureFlagAndValueType[],
                localOverrides: Record<string, boolean | string>,
                posthogClientFlagValues: Record<string, boolean | string>,
                payloadOverrides: PayloadOverrides,
                impersonatedFlagValues: Record<string, boolean | string> | null
            ): FlagWithOverrides[] => {
                return userFlags.map((flag) => {
                    const hasVariants = (flag.feature_flag.filters?.multivariate?.variants?.length || 0) > 0

                    const baseValue = impersonatedFlagValues
                        ? (impersonatedFlagValues[flag.feature_flag.key] ?? false)
                        : (posthogClientFlagValues[flag.feature_flag.key] ?? flag.value)

                    const currentValue =
                        flag.feature_flag.key in localOverrides ? localOverrides[flag.feature_flag.key] : baseValue

                    return {
                        ...flag,
                        hasVariants,
                        currentValue,
                        hasOverride: flag.feature_flag.key in localOverrides,
                        payloadOverride: payloadOverrides[flag.feature_flag.key],
                    }
                })
            },
        ],
        filteredFlags: [
            (s) => [s.searchTerm, s.userFlagsWithOverrideInfo],
            (searchTerm: string, userFlagsWithOverrideInfo: FlagWithOverrides[]): FlagWithOverrides[] => {
                return searchTerm
                    ? createFuse(userFlagsWithOverrideInfo, {
                          keys: ['feature_flag.key', 'feature_flag.name'],
                      })
                          .search(searchTerm)
                          .map(({ item }) => item)
                    : userFlagsWithOverrideInfo
            },
        ],
        countFlagsOverridden: [
            (s) => [s.localOverrides],
            (localOverrides: Record<string, boolean | string>) => Object.keys(localOverrides).length,
        ],
    }),
    listeners(({ actions, values }) => {
        const clearFeatureFlagOverrides = (): void => {
            const clientPostHog = values.posthog
            if (clientPostHog) {
                clientPostHog.featureFlags.overrideFeatureFlags(false)
                clientPostHog.featureFlags.reloadFeatureFlags()
                actions.storeLocalOverrides({})
            }
        }

        return {
            checkLocalOverrides: () => {
                const clientPostHog = values.posthog
                if (clientPostHog) {
                    const locallyOverrideFeatureFlags = clientPostHog.get_property('$override_feature_flags') || {}
                    actions.storeLocalOverrides(locallyOverrideFeatureFlags)
                }
            },
            setOverriddenUserFlag: ({ flagKey, overrideValue, payloadOverride }) => {
                const clientPostHog = values.posthog
                if (clientPostHog) {
                    const payloads = payloadOverride ? { [flagKey]: payloadOverride } : undefined
                    clientPostHog.featureFlags.overrideFeatureFlags({
                        flags: { ...values.localOverrides, [flagKey]: overrideValue },
                        payloads: payloads,
                    })
                    internalPosthog.capture(ANALYTICS_EVENTS.FLAG_OVERRIDDEN)
                    actions.checkLocalOverrides()
                    if (payloadOverride) {
                        actions.setPayloadOverride(flagKey, payloadOverride)
                    }

                    clientPostHog.featureFlags.reloadFeatureFlags()
                }
            },
            deleteOverriddenUserFlag: ({ flagKey }) => {
                const clientPostHog = values.posthog
                if (clientPostHog) {
                    const updatedFlags = { ...values.localOverrides }
                    delete updatedFlags[flagKey]
                    if (Object.keys(updatedFlags).length > 0) {
                        clientPostHog.featureFlags.overrideFeatureFlags({ flags: updatedFlags })
                    } else {
                        clientPostHog.featureFlags.overrideFeatureFlags(false)
                    }

                    internalPosthog.capture(ANALYTICS_EVENTS.FLAG_OVERRIDE_REMOVED)
                    actions.checkLocalOverrides()
                    clientPostHog.featureFlags.reloadFeatureFlags()
                }
            },
            savePayloadOverride: ({ flagKey }) => {
                try {
                    const draftPayload = values.draftPayloads[flagKey]
                    if (!draftPayload || draftPayload.trim() === '') {
                        actions.setPayloadError(flagKey, null)
                        actions.setPayloadOverride(flagKey, null)
                        actions.setOverriddenUserFlag(flagKey, true)
                        actions.setPayloadEditorOpen(flagKey, false)
                        return
                    }

                    const payload = JSON.parse(draftPayload)
                    actions.setPayloadError(flagKey, null)
                    actions.setOverriddenUserFlag(flagKey, true, payload)
                    actions.setPayloadEditorOpen(flagKey, false)
                } catch (e) {
                    actions.setPayloadError(flagKey, 'Invalid JSON')
                    logger.error('flags', 'Invalid JSON payload', { flag_key: flagKey })
                    captureException(e, 'flag_payload_parse', { flag_key: flagKey })
                }
            },
            loadFlagsForDistinctId: async ({ distinctId }, breakpoint) => {
                const result = await api.featureFlags.evaluationReasons<EvaluationReasonsResponse>(distinctId, {
                    context: 'load_flags_for_distinct_id',
                })
                breakpoint()

                if (!result.ok) {
                    return
                }

                const data = result.data
                const flagValues: Record<string, string | boolean> = {}
                for (const [key, entry] of Object.entries(data)) {
                    flagValues[key] = entry.value
                }

                actions.setImpersonatedFlagValues(flagValues)

                // Apply as overrides so the page actually re-renders with these flags
                const clientPostHog = values.posthog
                if (clientPostHog) {
                    clientPostHog.featureFlags.overrideFeatureFlags({ flags: flagValues })
                    actions.checkLocalOverrides()
                }

                internalPosthog.capture(ANALYTICS_EVENTS.FLAGS_IMPERSONATED, { distinct_id: distinctId })
            },
            clearImpersonation: () => {
                clearFeatureFlagOverrides()
            },
            clearAllOverrides: () => {
                clearFeatureFlagOverrides()
            },
            tokenExpired: () => {
                clearFeatureFlagOverrides()
            },
        }
    }),
    permanentlyMount(),
])

function getGroups(posthogInstance: PostHog | null): Record<string, any> {
    try {
        return posthogInstance?.getGroups() || {}
    } catch {
        return {}
    }
}
