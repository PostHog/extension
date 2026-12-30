describe('usage data consent in Safari', () => {
    let consent: typeof import('./usageDataConsent')

    beforeAll(async () => {
        // Without `sidePanel` and `sidebarAction` it stands for Safari.
        vi.stubGlobal('browser', {})
        vi.resetModules()
        consent = await import('./usageDataConsent')
    })

    afterAll(() => {
        vi.unstubAllGlobals()
    })

    test('stays off until the person answers', async () => {
        await expect(consent.isUsageDataAllowed()).resolves.toBe(false)
    })

    test.each([true, false])('follows the answer %s, and tells every panel', async (answer) => {
        const handler = vi.fn()
        const stop = consent.onUsageDataConsentChange(handler)

        await consent.saveUsageDataAnswer(answer)

        await expect(consent.isUsageDataAllowed()).resolves.toBe(answer)
        await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(answer))
        stop()
    })
})
