import type { PostHog } from 'posthog-js'

// The real SDK decides which extensions the toolbar's instance runs, so these tests use it.
vi.unmock('posthog-js')

describe('toolbarPosthogJS', () => {
    const originalConsoleError = console.error

    beforeEach(() => {
        vi.useFakeTimers()
        // posthog-js keeps the fetch it finds at import, so load a fresh copy after replacing it.
        vi.resetModules()
        global.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch
    })

    afterEach(() => {
        console.error = originalConsoleError
        delete (window as any)._POSTHOG_REMOTE_CONFIG
        vi.useRealTimers()
    })

    async function loadWithRemoteConfig(remoteConfig: Record<string, unknown>): Promise<PostHog> {
        // posthog-js applies remote config that is already on the window before it requests any.
        // Preloading it keeps these tests independent of how the SDK fetches config, which changes between
        // SDK versions. The proxy answers any token and records the lookups.
        const tokensLookedUp: string[] = []
        ;(window as any)._POSTHOG_REMOTE_CONFIG = new Proxy(
            {},
            {
                get: (_, token) => {
                    tokensLookedUp.push(String(token))
                    return { config: remoteConfig }
                },
            }
        )
        const { toolbarPosthogJS } = await import('~/shared/toolbarPosthogJS')
        toolbarPosthogJS.opt_in_capturing()
        await vi.advanceTimersByTimeAsync(1000)

        // Each test checks that a feature stays off, which also passes when the SDK never read this config.
        expect(tokensLookedUp).toContain(toolbarPosthogJS.config.token)

        return toolbarPosthogJS
    }

    it('leaves the host page console alone when remote config turns on console log capture', async () => {
        const hostConsoleError = vi.fn()
        console.error = hostConsoleError

        await loadWithRemoteConfig({ logs: { captureConsoleLogs: true } })

        expect(console.error).toBe(hostConsoleError)
    })

    it.each([
        ['heatmaps', { heatmaps: true }, (posthog: PostHog) => posthog.heatmaps?.isEnabled],
        [
            'dead clicks',
            { captureDeadClicks: true },
            (posthog: PostHog) => posthog.deadClicksAutocapture?.isEnabled(posthog.deadClicksAutocapture),
        ],
        [
            'web vitals',
            { capturePerformance: { web_vitals: true } },
            (posthog: PostHog) => posthog.webVitalsAutocapture?.isEnabled,
        ],
    ])('keeps %s capture of the host page off when remote config turns it on', async (_, remoteConfig, isEnabled) => {
        const toolbarPosthogJS = await loadWithRemoteConfig(remoteConfig)

        expect(isEnabled(toolbarPosthogJS)).toBe(false)
    })

    it("sends nothing when the website's storage already holds an opt-in for the same key", async () => {
        const sendBeacon = vi.fn(() => true)
        Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
        localStorage.setItem('__ph_opt_in_out_sTMFPsFhdP1Ssg', '1')
        const { toolbarPosthogJS } = await import('~/shared/toolbarPosthogJS')
        const { toolbarLogger } = await import('~/shared/toolbarLogger')
        expect(toolbarPosthogJS.has_opted_in_capturing()).toBe(true)
        // Compression doesn't follow the fake timers.
        toolbarPosthogJS.compression = undefined

        toolbarPosthogJS.capture('test event')
        toolbarLogger.info('test', 'test log')
        await vi.advanceTimersByTimeAsync(60_000)

        expect(fetch).not.toHaveBeenCalled()
        expect(sendBeacon).not.toHaveBeenCalled()
        delete (navigator as any).sendBeacon
    })

    describe('after someone turns usage data off', () => {
        const BATCH_MS = 5000
        const LONGEST_RETRY_MS = 60 * 60 * 1000
        const sendBeacon = vi.fn((_url: string, _body: Blob) => true)

        const requestsWith = (event: string): number =>
            vi.mocked(fetch).mock.calls.filter(([, options]) => String(options?.body).includes(event)).length

        beforeEach(() => {
            sendBeacon.mockClear()
            // jsdom has no sendBeacon, and posthog-js uses it when the page closes.
            Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
        })

        afterEach(() => {
            delete (navigator as any).sendBeacon
        })

        async function loadSharing(): Promise<typeof import('~/shared/toolbarPosthogJS')> {
            const module = await import('~/shared/toolbarPosthogJS')
            // Compression would hide the event names, and it doesn't follow the fake timers.
            module.toolbarPosthogJS.compression = undefined
            module.setUsageDataSending(true)
            await vi.advanceTimersByTimeAsync(BATCH_MS)
            return module
        }

        async function waitAndClosePage(): Promise<void> {
            await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS)
            window.dispatchEvent(new Event('pagehide'))
            await vi.advanceTimersByTimeAsync(BATCH_MS)
        }

        it.each(['stays open', 'closes'])('drops an event that waits for its batch when the page %s', async (page) => {
            const { setUsageDataSending, toolbarPosthogJS } = await loadSharing()
            toolbarPosthogJS.capture('test event')

            setUsageDataSending(false)

            if (page === 'closes') {
                window.dispatchEvent(new Event('pagehide'))
            }

            await waitAndClosePage()

            expect(requestsWith('test event')).toBe(0)
            expect(sendBeacon).not.toHaveBeenCalled()
        })

        it.each(['stays open', 'closes'])('drops an event that waits for a retry when the page %s', async (page) => {
            const { setUsageDataSending, toolbarPosthogJS } = await loadSharing()
            vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
            toolbarPosthogJS.capture('test event')
            await vi.waitFor(() => expect(requestsWith('test event')).toBe(1), { timeout: BATCH_MS })
            await vi.advanceTimersByTimeAsync(0)

            setUsageDataSending(false)

            if (page === 'closes') {
                window.dispatchEvent(new Event('pagehide'))
            }

            await waitAndClosePage()

            expect(requestsWith('test event')).toBe(1)
            expect(sendBeacon).not.toHaveBeenCalled()
        })

        it('drops an event that fails only afterwards', async () => {
            const { setUsageDataSending, toolbarPosthogJS } = await loadSharing()
            let failRequest: (error: Error) => void = () => undefined
            vi.mocked(fetch).mockImplementation(() => new Promise((_, reject) => (failRequest = reject)))
            toolbarPosthogJS.capture('test event')
            await vi.waitFor(() => expect(requestsWith('test event')).toBe(1), { timeout: BATCH_MS })

            setUsageDataSending(false)
            failRequest(new TypeError('Failed to fetch'))
            await waitAndClosePage()

            expect(requestsWith('test event')).toBe(1)
            expect(sendBeacon).not.toHaveBeenCalled()
        })

        it('sends and retries new events once it is on again', async () => {
            const { setUsageDataSending, toolbarPosthogJS } = await loadSharing()
            toolbarPosthogJS.capture('dropped event')
            setUsageDataSending(false)
            setUsageDataSending(true)
            await vi.advanceTimersByTimeAsync(BATCH_MS)

            vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
            toolbarPosthogJS.capture('new event')
            await vi.advanceTimersByTimeAsync(LONGEST_RETRY_MS)

            expect(requestsWith('dropped event')).toBe(0)
            expect(requestsWith('new event')).toBe(2)
        })
    })
})
