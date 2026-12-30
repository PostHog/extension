import { expectLogic } from 'kea-test-utils'

import { toolbarConfigLogic } from '~/shared/toolbarConfigLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

import { experimentsLogic } from './experimentsLogic'

// The toolbar logger mirrors intentional error/auth paths to the console (its job on
// websites); tests exercise those paths on purpose, so stub the boundary.
vi.mock('~/shared/toolbarLogger', () => ({
    toolbarLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const web_experiments = [{ id: 1, name: 'Test Experiment 1', variants: {} }]

function mockFetch(response: Partial<Response> & { json?: () => Promise<unknown> }): void {
    global.fetch = vi.fn(() => Promise.resolve(response as Response))
}

describe('experimentsLogic', () => {
    let logic: ReturnType<typeof experimentsLogic.build>
    const savedFetch = global.fetch

    afterAll(() => {
        global.fetch = savedFetch
    })

    function mountLogic({ signedIn = true }: { signedIn?: boolean } = {}): void {
        initKeaTests()
        mountSignedInConfig()
        if (!signedIn) {
            toolbarConfigLogic.actions.tokenExpired()
        }

        logic = experimentsLogic()
        logic.mount()
    }

    it('loads experiments on a successful response', async () => {
        mockFetch({ ok: true, status: 200, json: () => Promise.resolve({ results: web_experiments }) })
        mountLogic()

        await expectLogic(logic, () => {
            logic.actions.getExperiments()
        })
            .toDispatchActions(['getExperiments', 'getExperimentsSuccess'])
            .toMatchValues({ allExperiments: web_experiments })
    })

    it('returns an empty list when unauthenticated (stubbed 401)', async () => {
        mountLogic({ signedIn: false })

        await expectLogic(logic, () => {
            logic.actions.getExperiments()
        })
            .toDispatchActions(['getExperiments', 'getExperimentsSuccess'])
            .toMatchValues({ allExperiments: [] })
    })

    it('soft-fails to an empty list on a 5xx server error', async () => {
        mockFetch({ ok: false, status: 503, json: () => Promise.reject(new Error('unused')) })
        mountLogic()

        await expectLogic(logic, () => {
            logic.actions.getExperiments()
        })
            .toDispatchActions(['getExperiments', 'getExperimentsSuccess'])
            .toMatchValues({ allExperiments: [] })
    })

    it.each([
        ['a non-2xx response', { ok: false, status: 404, json: () => Promise.resolve({}) }],
        [
            'the body is not valid JSON',
            { ok: true, status: 200, json: () => Promise.reject(new Error('Unexpected token')) },
        ],
        [
            'results is not an array',
            { ok: true, status: 200, json: () => Promise.resolve({ results: { unexpected: true } }) },
        ],
    ] as [string, Partial<Response> & { json?: () => Promise<unknown> }][])(
        'soft-fails to an empty list when %s',
        async (_name, fetchResponse) => {
            mockFetch(fetchResponse)
            mountLogic()

            await expectLogic(logic, () => {
                logic.actions.getExperiments()
            })
                .toDispatchActions(['getExperiments', 'getExperimentsSuccess'])
                .toMatchValues({ allExperiments: [] })
        }
    )
})
