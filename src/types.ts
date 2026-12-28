// The parts of the PostHog API's types the extension reads or writes.

export interface UserBasicType {
    id: number
    uuid: string
    first_name: string
    last_name?: string
    email: string
}

export interface SessionTeam {
    id: number
    project_id: number
    name: string
}

/** The signed-in user, from `/api/users/@me/`. */
export interface SessionUser {
    distinct_id?: string | null
    organization: {
        id: string
        name: string
        teams: SessionTeam[]
    }
    team: SessionTeam
}

/** The project settings the panel reads, from `/api/organizations/:id/projects/:id/`. */
export interface ProjectSettings {
    app_urls?: (string | null)[]
    data_attributes?: unknown
}

export type ToolbarEntitlements = Record<string, boolean>

export interface PaginatedResponse<T> {
    results: T[]
    next?: string | null
    previous?: string | null
}

export enum AvailableFeature {
    TOOLBAR_HEATMAPS = 'toolbar_heatmaps',
}

export enum AccessControlLevel {
    None = 'none',
    Member = 'member',
    Admin = 'admin',
    Viewer = 'viewer',
    Editor = 'editor',
    Manager = 'manager',
}

export enum PropertyFilterType {
    Event = 'event',
    Element = 'element',
    Feature = 'feature',
}

export enum PropertyOperator {
    Exact = 'exact',
    IsNot = 'is_not',
    Regex = 'regex',
}

export interface AnyPropertyFilter {
    type: PropertyFilterType
    key: string
    value?: string | number | boolean | (string | number)[] | null
    operator?: PropertyOperator
}

export interface ElementType {
    attr_class?: string[]
    attr_id?: string
    attributes: Record<string, string>
    href?: string
    nth_child?: number
    nth_of_type?: number
    order?: number
    tag_name: string
    text?: string
}

export type ActionStepStringMatching = 'contains' | 'exact' | 'regex'

export interface ActionStepType {
    event?: string | null
    properties?: AnyPropertyFilter[]
    selector?: string | null
    /** @deprecated Only `selector` should be used now. */
    tag_name?: string
    text?: string | null
    text_matching?: ActionStepStringMatching | null
    href?: string | null
    href_matching?: ActionStepStringMatching | null
    url?: string | null
    url_matching?: ActionStepStringMatching | null
    name?: string | null
}

export interface ActionType {
    id: number
    name: string | null
    description?: string
    steps?: ActionStepType[]
    created_at: string
    created_by: UserBasicType | null
    deleted?: boolean
    tags?: string[]
    pinned_at: string | null
    user_access_level?: AccessControlLevel
    _create_in_folder?: string | null
}

export interface EventType {
    id: string
    distinct_id: string
    properties: Record<string, any>
    event: string
    timestamp: string
    elements: ElementType[]
    uuid?: string
}

export interface EventDefinition {
    id: string
    name: string
    description?: string
    media_preview_urls?: string[]
}

export interface CoreFilterDefinition {
    label: string
    description?: React.ReactNode
    examples?: (string | number | boolean)[]
    /** Calculated from other properties, so it is never "sent as" this name. */
    virtual?: boolean
}

export interface MultivariateFlagVariant {
    key: string
    name?: string | null
    rollout_percentage: number
}

export interface FeatureFlagType {
    id: number | null
    key: string
    name: string
    active: boolean
    deleted?: boolean
    filters: {
        groups?: unknown[]
        multivariate?: { variants: MultivariateFlagVariant[] } | null
        payloads?: Record<string, any>
    }
}

export interface CombinedFeatureFlagAndValueType {
    feature_flag: FeatureFlagType
    value: boolean | string
}

export type ExperimentIdType = number | 'new' | 'web'

export enum ExperimentStatus {
    Draft = 'draft',
    Running = 'running',
    Paused = 'paused',
    ExposureFrozen = 'exposure_frozen',
    Stopped = 'stopped',
}

export interface Experiment {
    id: ExperimentIdType
    name: string
    description?: string
    feature_flag_key: string
    feature_flag?: Pick<FeatureFlagType, 'id' | 'key' | 'name' | 'active' | 'filters'>
    parameters?: Record<string, unknown>
    start_date?: string | null
    end_date?: string | null
    status?: ExperimentStatus | null
    archived?: boolean
    created_at: string | null
    created_by: UserBasicType | null
    updated_at?: string | null
}

export type WebVitalsMetric = 'INP' | 'LCP' | 'CLS' | 'FCP'
export type WebVitalsMetricBand = 'good' | 'needs_improvements' | 'poor'

export interface DateMappingOption {
    key: string
    /** Hidden for new filters, and kept so an existing filter still shows its label. */
    inactive?: boolean
    values: string[]
}
