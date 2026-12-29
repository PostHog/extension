import { chromium } from 'playwright'

/** CHROMIUM_PATH=<executable> uses that browser instead of the one Playwright installs. */
export const CHROMIUM = process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : { channel: 'chromium' }

/** Starts Chromium with the extension, and returns its service worker and its ID too. */
export async function launchWithExtension(profileDir, extensionDir, { args = [], ...options }) {
    const browser = await chromium.launchPersistentContext(profileDir, {
        ...CHROMIUM,
        headless: true,
        args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, ...args],
        ...options,
    })
    const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'))
    return { browser, worker, extensionId: new URL(worker.url()).host }
}
