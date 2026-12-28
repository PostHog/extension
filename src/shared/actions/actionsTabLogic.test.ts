import { expectLogic } from 'kea-test-utils'
import type { Mock } from 'vitest'

import { actionsLogic } from '~/shared/actions/actionsLogic'
import { actionsTabLogic } from '~/shared/actions/actionsTabLogic'
import { toolbarLogic } from '~/shared/bar/toolbarLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

// The toolbar logger mirrors intentional error/auth paths to the console (its job on
// websites); tests exercise those paths on purpose, so stub the boundary.
vi.mock('~/shared/toolbarLogger', () => ({
    toolbarLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

const mockAction = {
    id: 42,
    name: 'Test Action',
    steps: [],
    created_at: '',
    created_by: null,
    pinned_at: null,
}

describe('actionsTabLogic form submission', () => {
    // These suites intentionally reject requests to exercise error states; the
    // failures are asserted via authStatus/values, so skip the global loader logging.

    let logic: ReturnType<typeof actionsTabLogic.build>

    beforeEach(() => {
        initKeaTests()
        mountSignedInConfig()
        toolbarLogic().mount()
        actionsLogic().mount()
        logic = actionsTabLogic()
        logic.mount()
    })

    it('creates a new action via POST', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => Promise.resolve(mockAction),
            } as any as Response)
        )

        logic.actions.newAction()
        logic.actions.setActionFormValue('name', 'Test Action')

        await expectLogic(logic, () => {
            logic.actions.submitActionForm()
        })
            .delay(0)
            .toDispatchActions(['submitActionForm', 'submitActionFormSuccess'])

        expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/projects/1/actions/'),
            expect.objectContaining({ method: 'POST' })
        )
    })

    it('updates an existing action via PATCH', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => Promise.resolve(mockAction),
            } as any as Response)
        )

        logic.actions.selectAction(42)
        logic.actions.setActionFormValue('name', 'Updated Action')

        await expectLogic(logic, () => {
            logic.actions.submitActionForm()
        })
            .delay(0)
            .toDispatchActions(['submitActionForm', 'submitActionFormSuccess'])

        expect(global.fetch).toHaveBeenCalledWith(
            expect.stringContaining('/api/projects/1/actions/42/'),
            expect.objectContaining({ method: 'PATCH' })
        )
    })

    it('handles error response with detail message', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: false,
                status: 400,
                json: () => Promise.resolve({ detail: 'Validation error' }),
            } as any as Response)
        )

        logic.actions.newAction()
        logic.actions.setActionFormValue('name', 'Bad Action')

        await expectLogic(logic, () => {
            logic.actions.submitActionForm()
        })
            .delay(0)
            .toDispatchActions(['submitActionForm', 'submitActionFormFailure'])
            .toNotHaveDispatchedActions(['submitActionFormSuccess'])
    })

    it('handles error response when json parsing fails', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: false,
                status: 500,
                json: () => Promise.reject(new Error('parse error')),
            } as any as Response)
        )

        logic.actions.newAction()
        logic.actions.setActionFormValue('name', 'Server Error Action')

        await expectLogic(logic, () => {
            logic.actions.submitActionForm()
        })
            .delay(0)
            .toDispatchActions(['submitActionForm', 'submitActionFormFailure'])
            .toNotHaveDispatchedActions(['submitActionFormSuccess'])
    })

    it('sets creation_context when automatic action creation is enabled', async () => {
        global.fetch = vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => Promise.resolve(mockAction),
            } as any as Response)
        )

        logic.actions.setAutomaticActionCreationEnabled(true, 'Auto Action')
        logic.actions.newAction()

        await expectLogic(logic, () => {
            logic.actions.submitActionForm()
        })
            .delay(0)
            .toDispatchActions(['submitActionForm', 'submitActionFormSuccess'])

        const fetchCall = (global.fetch as Mock).mock.calls[0]
        const body = JSON.parse(fetchCall[1].body)
        expect(body.creation_context).toBe('onboarding')
    })
})
