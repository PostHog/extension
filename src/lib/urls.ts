/** Pages of the PostHog app that the extension links to. */
export const urls = {
    action: (id: string | number): string => `/data-management/actions/${id}`,
    actions: (): string => '/data-management/actions',
    experiment: (id: string | number): string => `/experiments/${id}`,
    experiments: (): string => '/experiments',
    featureFlag: (id: string | number): string => `/feature-flags/${id}`,
    featureFlags: (): string => '/feature-flags',
    heatmap: (id: string | number): string => `/heatmaps/${id}`,
    heatmaps: (): string => '/heatmaps',
    sessionProfile: (id: string): string => `/sessions/${id}`,
    settings: (section: string = 'project', setting?: string): string =>
        `/settings/${section}${setting ? `#${setting}` : ''}`,
    webAnalyticsWebVitals: (): string => '/web/web-vitals',
}
