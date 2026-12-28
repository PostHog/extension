// The made-up PostHog data the images show, for the example site https://www.twig.com.

export const SITE_ORIGIN = 'https://www.twig.com'
const PROJECT_NAME = 'Twig'
export const TEAM_ID = 2
const PROJECT_ID = 1

export const FLAGS = [
    { id: 11, key: 'homepage-headline', value: 'control', variants: ['control', 'cozy'] },
    { id: 12, key: 'ai-trip-planner', value: true },
    { id: 13, key: 'instant-booking', value: false },
    { id: 14, key: 'host-spotlight', value: true },
    { id: 15, key: 'map-search', value: false },
]

/** The clicks on each element, by a selector that finds it on the site. */
export const CLICKS = [
    { selector: '.vac-trip-search-submit', autocapture: 1842, rageclick: 21 },
    { selector: 'a[href="/stays/stay-01"]', autocapture: 1127 },
    { selector: 'a[href="/stays/stay-02"]', autocapture: 868 },
    { selector: '#trip-search-check-in', autocapture: 731 },
    { selector: 'a[href="/stays/stay-03"]', autocapture: 645 },
    { selector: 'header a[href="/hosting"], nav a[href="/hosting"]', autocapture: 214 },
    { selector: '#trip-search-guests', autocapture: 402 },
    { selector: 'a[href^="/login"]', autocapture: 187 },
]

export const ACTIONS = [
    { id: 1, name: 'Searched for a stay', selector: '.vac-trip-search-submit' },
    { id: 2, name: 'Viewed the A-frame cabin', selector: 'a[href="/stays/stay-01"]' },
    { id: 3, name: 'Started hosting', selector: 'a[href="/hosting"]' },
].map(({ selector, ...action }) => ({
    ...action,
    steps: [{ event: '$autocapture', selector, url: null }],
    created_at: '2026-01-01T00:00:00Z',
}))

export const sessionAnswers = {
    '/api/users/@me/': {
        distinct_id: 'example-person',
        email: 'person@example.com',
        organization: {
            id: 'organization-id',
            name: PROJECT_NAME,
            teams: [{ id: TEAM_ID, project_id: PROJECT_ID, name: PROJECT_NAME }],
        },
        team: { id: TEAM_ID, project_id: PROJECT_ID, name: PROJECT_NAME },
    },
    '/api/user/toolbar_entitlements': { entitlements: { toolbar_heatmaps: true } },
    [`/api/organizations/organization-id/projects/${PROJECT_ID}/`]: {
        app_urls: [SITE_ORIGIN],
        data_attributes: ['data-attr'],
    },
}
