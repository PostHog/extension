// What the test of every browser needs: the servers, the build, and a driver for the panel.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { startBlockingProxy } from './blockingProxy.mjs'
import { startMockPostHog } from './mockPostHog.mjs'
import { startTestSite } from './testSite.mjs'

const root = path.resolve(import.meta.dirname, '..')
const TIMEOUT_MS = 15_000
// Long enough for a loop of requests to show itself.
const LOOP_MS = 1500

export const distDir = (browser) => path.join(root, 'dist', browser)

export async function step(name, run) {
    await run()
    console.log(`✓ ${name}`)
}

export async function waitFor(condition, message, timeoutMs = TIMEOUT_MS) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
        const result = await condition()
        if (result) {
            return result
        }

        await sleep(100)
    }

    throw new Error(`Timed out: ${message}`)
}

/** Where to save a picture, or null when nobody asked for pictures. */
export function screenshotPath(name) {
    const folder = process.env.SCREENSHOTS
    if (!folder) {
        return null
    }

    fs.mkdirSync(folder, { recursive: true })
    return path.join(folder, `${name}.png`)
}

/** Starts a website, a mock of PostHog and a proxy that blocks the internet, and builds the extension for them. */
export async function startTest(siteOptions) {
    const site = await startTestSite(siteOptions)
    const postHog = await startMockPostHog(new URL(site.url).origin)
    const proxy = await startBlockingProxy()

    // The published OAuth client is real and refuses an unpacked Chrome build, so the test uses one of its own.
    execFileSync('node', ['scripts/build.mjs'], {
        cwd: root,
        stdio: 'inherit',
        env: {
            ...process.env,
            EXTENSION_OAUTH_CLIENT_ID: 'https://client.example/metadata.json',
            EXTENSION_SAFARI_REDIRECT_URI: `${postHog.origin}/signed-in`,
        },
    })

    const stop = () => {
        postHog.stop()
        proxy.stop()
        site.stop()
    }

    return { site, postHog, proxy, stop }
}

/** Runs in the panel. Reads a value of the extension's private storage, or replaces it. */
async function usePrivateStorage({ key, newValue }) {
    // Opening a database that doesn't exist yet would create it empty.
    if (!(await indexedDB.databases()).some(({ name }) => name === 'posthog')) {
        return null
    }

    const finish = (request) =>
        new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
    const database = await finish(indexedDB.open('posthog'))
    const store = database.transaction('private', 'readwrite').objectStore('private')
    const value = await finish(newValue === undefined ? store.get(key) : store.put(newValue, key))
    database.close()

    return value ?? null
}

export const readPrivate = async (panel, key) => await panel.evaluate(usePrivateStorage, { key })

/** Makes the panel use the mock of PostHog. The panel saves its default host when it starts, so this waits for that. */
export async function pointAtMockPostHog(panel, { origin }) {
    await waitFor(() => readPrivate(panel, 'posthogUiHost'), 'the panel saves its default host')
    await panel.evaluate(usePrivateStorage, { key: 'posthogUiHost', newValue: origin })
    await panel.reloadPanel()
}

/** Waits for one refresh of the token after `trigger`, and fails when more follow. */
export async function refreshesOnce({ state }, trigger) {
    const before = state.tokenRequests.length
    await trigger()
    await waitFor(() => state.tokenRequests.length > before, 'the token refreshes')
    await sleep(LOOP_MS)
    assert.equal(state.tokenRequests.length, before + 1)
    assert.equal(state.tokenRequests.at(-1).grant_type, 'refresh_token')
}

/**
 * Drives the panel with scripts, for a browser whose test tool can't click in it. `evaluate` runs a function in the
 * panel. The panel can render again between two scripts, so one script both finds an element and uses it.
 */
export function scriptedPanel(evaluate) {
    const isShown = async (name) => await evaluate((name) => !!document.querySelector(`[data-attr="${name}"]`), name)

    /** Sends every event of a mouse press, because a select opens on the first one. */
    const press = async (selector, text = '') =>
        await waitFor(
            () =>
                evaluate(
                    (selector, text) => {
                        const element = [...document.querySelectorAll(selector)].find(({ innerText }) =>
                            innerText.includes(text)
                        )
                        for (const type of [
                            'pointermove',
                            'pointerdown',
                            'mousedown',
                            'pointerup',
                            'mouseup',
                            'click',
                        ]) {
                            const EventClass = type.startsWith('pointer') ? PointerEvent : MouseEvent
                            element?.dispatchEvent(
                                new EventClass(type, { bubbles: true, cancelable: true, pointerType: 'mouse' })
                            )
                        }

                        return !!element
                    },
                    selector,
                    text
                ),
            `${selector} shows`
        )

    return {
        evaluate,
        isShown,
        waitForShown: async (name) => await waitFor(() => isShown(name), `${name} shows`),
        waitForText: async (text) =>
            await waitFor(() => evaluate((text) => document.body.innerText.includes(text), text), `"${text}" shows`),
        click: async (name) =>
            await waitFor(
                () =>
                    evaluate((name) => {
                        const element = document.querySelector(`[data-attr="${name}"]`)
                        element?.click()
                        return !!element
                    }, name),
                `${name} shows`
            ),
        chooseProject: async (name) => {
            await press('[data-attr="toolbar-extension-project"]')
            // The list ignores a press right after it opens.
            await sleep(500)
            await press('[role="option"]', name)
        },
    }
}
