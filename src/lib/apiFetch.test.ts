import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

import { apiFetch } from './apiFetch'
import { sessionLogic } from './sessionLogic'

test.each([
    [401, { isAuthenticated: false, wasRequestDenied: false }],
    [403, { isAuthenticated: true, wasRequestDenied: true }],
    [500, { isAuthenticated: true, wasRequestDenied: false }],
])('only an ended session signs the tools out: %s', async (status, expected) => {
    initKeaTests()
    mountSignedInConfig()
    global.fetch = vi.fn(async () => Response.json({}, { status }))

    await apiFetch('/api/projects/1/actions/')

    expect(sessionLogic.values).toMatchObject(expected)
})
