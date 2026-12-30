import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

import { toolbarConfigLogic } from './toolbarConfigLogic'
import { toolbarFetch } from './toolbarFetch'

test.each([
    [401, { isAuthenticated: false, wasRequestDenied: false }],
    [403, { isAuthenticated: true, wasRequestDenied: true }],
    [500, { isAuthenticated: true, wasRequestDenied: false }],
])('only an ended session signs the tools out: %s', async (status, expected) => {
    initKeaTests()
    mountSignedInConfig()
    global.fetch = vi.fn(async () => Response.json({}, { status }))

    await toolbarFetch('/api/projects/1/actions/')

    expect(toolbarConfigLogic.values).toMatchObject(expected)
})
