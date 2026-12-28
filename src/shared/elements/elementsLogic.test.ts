import { elementsLogic } from '~/shared/elements/elementsLogic'
import { initKeaTests, mountSignedInConfig } from '~/test/initKeaTests'

describe('elementsLogic', () => {
    afterEach(() => {
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    it('does not measure the page after it unmounts', () => {
        vi.useFakeTimers()
        initKeaTests()
        mountSignedInConfig()
        const unmount = elementsLogic().mount()
        const getComputedStyle = vi.spyOn(window, 'getComputedStyle')

        unmount()
        vi.runAllTimers()

        expect(getComputedStyle).not.toHaveBeenCalled()
    })
})
