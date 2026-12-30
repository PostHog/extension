import { Experiment } from '~/types'

export type WebExperimentDraftType = Omit<
    Experiment,
    | 'id'
    | 'created_at'
    | 'created_by'
    | 'feature_flag_key'
    | 'filters'
    | 'metrics'
    | 'metrics_secondary'
    | 'primary_metrics_ordered_uuids'
    | 'secondary_metrics_ordered_uuids'
    | 'saved_metrics_ids'
    | 'saved_metrics'
    | 'parameters'
    | 'secondary_metrics'
    | 'updated_at'
    | 'user_access_level'
>

export interface WebExperimentForm extends WebExperimentDraftType {
    variants: Record<string, WebExperimentVariant>
    original_html_state?: Record<string, any>
}

export type WebExperimentUrlMatchType = 'regex' | 'not_regex' | 'exact' | 'is_not' | 'icontains' | 'not_icontains'

export interface WebExperiment extends Experiment {
    variants: Record<string, WebExperimentVariant>
}

export interface WebExperimentVariant {
    is_new?: boolean
    conditions?: {
        url?: string
        urlMatchType?: WebExperimentUrlMatchType
        utm?: {
            utm_source?: string
            utm_medium?: string
            utm_campaign?: string
            utm_term?: string
        }
    } | null
    transforms: WebExperimentTransform[]
    rollout_percentage?: number
}

export interface WebExperimentTransform {
    selector?: string
    attributes?: {
        attribute_name: string
        attribute_value: string
    }[]
    text?: string
    html?: string
    imgUrl?: string
    css?: string | null
}
