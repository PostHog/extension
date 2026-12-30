import type { flagsLogicValues } from '~/tools/flags/page/flagsLogic'

type FilteredFlag = flagsLogicValues['filteredFlags'][number]

/** One feature flag, in a shape the page can post and the panel can render. */
export interface FlagInfo {
    key: string
    id: number | null
    /** The value PostHog evaluates for the signed-in user. Choosing it again removes the override. */
    value: string | boolean
    currentValue: string | boolean
    hasOverride: boolean
    variants: { key: string; name: string | null; rolloutPercentage: number | null }[]
    payloadOverride: unknown
}

export function toFlagInfo({
    feature_flag,
    value,
    currentValue,
    hasOverride,
    payloadOverride,
}: FilteredFlag): FlagInfo {
    return {
        key: feature_flag.key,
        id: feature_flag.id ?? null,
        value,
        currentValue,
        hasOverride,
        variants: (feature_flag.filters?.multivariate?.variants ?? []).map((variant) => ({
            key: variant.key,
            name: variant.name ?? null,
            rolloutPercentage: variant.rollout_percentage ?? null,
        })),
        payloadOverride: payloadOverride ?? null,
    }
}
