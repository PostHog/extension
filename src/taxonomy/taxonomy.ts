import type { CoreFilterDefinition } from '~/types'

import definitions from './definitions.json'
import { transformDescription } from './transformDescription'

type RawDefinition = Omit<CoreFilterDefinition, 'description'> & { description?: string }
export type DefinitionGroup = keyof typeof definitions

const DEFINITIONS: Record<DefinitionGroup, Record<string, RawDefinition>> = definitions

export const EVENT_NAMES = new Set(Object.keys(DEFINITIONS.events))
export const PROPERTY_KEYS = Object.keys(DEFINITIONS.event_properties)

/** What PostHog calls an event or a property it defines, or null for one that a site defines. */
export function getCoreFilterDefinition(key: string, group: DefinitionGroup): CoreFilterDefinition | null {
    if (Object.hasOwn(DEFINITIONS[group], key)) {
        const { description, ...definition } = DEFINITIONS[group][key]
        return { ...definition, description: description ? transformDescription(description) : undefined }
    }

    return getDerivedDefinition(key)
}

/** Keys that carry an id or a flag key after a known prefix. */
function getDerivedDefinition(key: string): CoreFilterDefinition | null {
    const [prefix, suffix] = splitKnownPrefix(key)
    if (!suffix) {
        return null
    }

    switch (prefix) {
        case '$survey_responded/':
            return {
                label: `Survey Responded: ${suffix}`,
                description: `Whether the user responded to survey with ID: "${suffix}".`,
            }
        case '$survey_dismissed/':
            return {
                label: `Survey Dismissed: ${suffix}`,
                description: `Whether the user dismissed survey with ID: "${suffix}".`,
            }
        case '$survey_response_':
            return getSurveyResponseDefinition(suffix)
        case '$feature/':
            return {
                label: `Feature: ${suffix}`,
                description: `Value for the feature flag "${suffix}" when this event was sent.`,
                examples: ['true', 'variant-1a'],
            }
        case '$feature_enrollment/':
            return {
                label: `Feature Enrollment: ${suffix}`,
                description: `Whether the user has opted into the "${suffix}" beta program.`,
                examples: ['true', 'false'],
            }
        case '$feature_interaction/':
            return {
                label: `Feature Interaction: ${suffix}`,
                description: `Whether the user has interacted with "${suffix}".`,
                examples: ['true', 'false'],
            }
        default:
            return null
    }
}

const KNOWN_PREFIXES = [
    '$survey_responded/',
    '$survey_dismissed/',
    '$survey_response_',
    '$feature/',
    '$feature_enrollment/',
    '$feature_interaction/',
]

function splitKnownPrefix(key: string): [string | null, string] {
    const prefix = KNOWN_PREFIXES.find((candidate) => key.startsWith(candidate)) ?? null
    return [prefix, prefix ? key.slice(prefix.length) : '']
}

const SHORT_ID_LENGTH = 8

function getSurveyResponseDefinition(suffix: string): CoreFilterDefinition {
    const parsedIndex = Number(suffix)
    if (Number.isInteger(parsedIndex) && parsedIndex >= 0) {
        const index = parsedIndex + 1
        const ordinal = index === 1 ? 'st' : index === 2 ? 'nd' : index === 3 ? 'rd' : 'th'
        return {
            label: `Survey response for ${index}${ordinal} question`,
            description: `The response value for the ${index}${ordinal} question in the survey.`,
        }
    }

    return {
        label: `Survey response (${suffix.slice(0, SHORT_ID_LENGTH)}…)`,
        description: `Response for survey question with ID "${suffix}".`,
    }
}

const EXTERNAL_PROPERTY_SOURCES = [
    { id: 'langfuse', prefix: 'langfuse ' },
    { id: 'expo', prefix: 'eas/' },
] as const

/** The product that sent a property, for keys that carry a recognized namespace. */
export function getExternalPropertySource(key: string): string | null {
    return EXTERNAL_PROPERTY_SOURCES.find(({ prefix }) => key.startsWith(prefix))?.id ?? null
}

// PostHog's own properties without a `$` prefix, which the event debugger can hide.
const BILLING_PRODUCTS = [
    'data_warehouse',
    'error_tracking',
    'feature_flags',
    'integrations',
    'llm_analytics',
    'logs',
    'platform_and_support',
    'posthog_ai',
    'product_analytics',
    'realtime_destinations',
    'session_replay',
    'surveys',
    'workflows_emails',
] as const

const BILLING_USAGE_CATEGORIES = [
    'current_amount_usd',
    'current_usage',
    'custom_limits',
    'custom_limits_usd',
    'free_allocation',
    'percentage_usage',
    'projected_usage',
    'unit_amount_usd',
    'usage_limit',
] as const

export const CLOUD_INTERNAL_POSTHOG_PROPERTY_KEYS = [
    'billing_period_end',
    'billing_period_start',
    'current_total_amount_usd',
    'customer_deactivated',
    'has_billing_plan',
    'is_demo_project',
    'realm',
    'email_service_available',
    'slack_service_available',
    'commit_sha',
    ...BILLING_USAGE_CATEGORIES.flatMap((category) => BILLING_PRODUCTS.map((product) => `${category}.${product}`)),
]
