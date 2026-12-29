// Loads the built extension in Chromium and uses it against a local mock of PostHog.
//
//   pnpm test:e2e:chrome          builds the extension with a test OAuth client first
//   SCREENSHOTS=<folder>          also saves a picture of each step
//   COLOR_SCHEME=dark             uses the dark theme
//   CHROMIUM_PATH=<executable>    uses this browser instead of the one Playwright installs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

import { OTHER_TEAM_ID, TEAM_ID, startMockPostHog } from './mockPostHog.mjs'
import { startTestSite } from './testSite.mjs'

const root = path.resolve(import.meta.dirname, '..')
const extensionDir = path.join(root, 'dist/chrome')
const PANEL_WIDTH = 400

const byDataAttr = (name) => `[data-attr="${name}"]`

async function step(name, run) {
    await run()
    console.log(`✓ ${name}`)
}

// Chrome gives an unpacked build an ID of its own, which the published OAuth client refuses.
execFileSync('node', ['scripts/build.mjs'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, EXTENSION_OAUTH_CLIENT_ID: 'https://client.example/metadata.json' },
})

const site = await startTestSite()
const postHog = await startMockPostHog(new URL(site.url).origin)
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posthog-extension-e2e-'))
const browser = await chromium.launchPersistentContext(profileDir, {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }),
    headless: true,
    colorScheme: process.env.COLOR_SCHEME === 'dark' ? 'dark' : 'light',
    viewport: { width: PANEL_WIDTH, height: 800 },
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
})

// The extension reports its own usage to PostHog, which a test must not do.
await browser.route(/^https:/, (route) => route.fulfill({ json: {} }))

const logs = []
const watchLogs = (page, name) => {
    page.on('pageerror', (error) => logs.push(`${name}: ${error.message}`))
    page.on('console', (message) => {
        // posthog-js warns about how the extension sets it up, which is on purpose.
        const isProblem = message.type() === 'error' || message.type() === 'warning'
        if (isProblem && !message.text().startsWith('[PostHog.js]')) {
            logs.push(`${name}: ${message.text()}`)
        }
    })
}

async function screenshot(page, name) {
    if (process.env.SCREENSHOTS) {
        fs.mkdirSync(process.env.SCREENSHOTS, { recursive: true })
        await page.screenshot({ path: path.join(process.env.SCREENSHOTS, `${name}.png`) })
    }
}

try {
    const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'))
    const extensionId = new URL(worker.url()).host
    await worker.evaluate(async (uiHost) => await chrome.storage.local.set({ posthogUiHost: uiHost }), postHog.origin)

    const website = await browser.newPage()
    watchLogs(website, 'website')
    await website.goto(site.url)

    // Chrome opens a side panel only for a click on its own toolbar, so the panel runs in a tab of the same window.
    const panel = await browser.newPage()
    watchLogs(panel, 'panel')
    await panel.goto(`chrome-extension://${extensionId}/panel.html`)
    await website.bringToFront()

    const connect = panel.locator(byDataAttr('toolbar-extension-connect'))
    const tools = panel.locator('[data-attr^="toolbar-extension-feature-"], [data-attr^="toolbar-extension-mode-"]')
    const storedSessions = async () =>
        await worker.evaluate(async () => (await chrome.storage.local.get('posthogToolbarTokens')).posthogToolbarTokens)

    await step('the panel asks to connect before it opens any window', async () => {
        await connect.waitFor()
        assert.deepEqual([...postHog.state.authorizeRequests, ...postHog.state.apiRequests], [])
        await screenshot(panel, '1-not-connected')
    })

    await step('a token for two projects is refused', async () => {
        postHog.state.scopedTeams = [TEAM_ID, 3]
        await connect.click()
        await panel.getByText('one project at a time').waitFor()
        assert.equal(await storedSessions(), undefined)
        await screenshot(panel, '2-not-one-project')
        postHog.state.scopedTeams = [TEAM_ID]
    })

    await step('a click signs in, and the tools start on the page', async () => {
        await connect.click()
        await tools.first().waitFor()
        await website.locator('#__POSTHOG_TOOLBAR_EXTENSION__').waitFor({ state: 'attached' })
        assert.deepEqual(Object.keys(await storedSessions()), [`${postHog.origin}|${TEAM_ID}`])
        // The person picks the project on the consent screen.
        assert.ok(postHog.state.authorizeRequests.every((query) => !('team_id' in query)))
        assert.equal(postHog.state.apiRequests[0], `GET /api/projects/${TEAM_ID}/extension/context/`)
        await screenshot(panel, '3-tools')
    })

    await step('the page tools load data through the worker', async () => {
        await panel.locator(byDataAttr('toolbar-extension-mode-actions')).click()
        await panel.getByText('Clicked sign up').waitFor()
        await screenshot(panel, '4-actions')
        await screenshot(website, '4-website')
    })

    await step('no token reaches the website or the content script', async () => {
        const [{ accessToken }] = Object.values(await storedSessions())
        assert.ok(accessToken)
        const readFromContentScript = async () =>
            await worker.evaluate(async () => {
                const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' })
                const [{ result }] = await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: async () => {
                        const stored = await chrome.storage.local.get(null).catch((error) => String(error))
                        return JSON.stringify([stored, { ...localStorage }, { ...sessionStorage }])
                    },
                })
                return result
            })
        const visible = await readFromContentScript()
        assert.ok(visible.includes('Error'), `the content script can read storage: ${visible}`)
        assert.ok(!visible.includes(accessToken))
    })

    await step('an expired token refreshes once, without a window', async () => {
        const before = postHog.state.tokenRequests.length
        postHog.expireTokens()
        await website.reload()
        await panel.locator(byDataAttr('toolbar-extension-mode-actions')).waitFor()
        await panel.getByText('Clicked sign up').or(tools.first()).first().waitFor()
        await postHogSettles(before + 1)
        assert.equal(postHog.state.tokenRequests.at(-1).grant_type, 'refresh_token')
    })

    await step('a person who connected with an older version stays connected', async () => {
        const before = postHog.state.authorizeRequests.length
        await worker.evaluate(async () => await chrome.storage.local.remove('posthogConnectedProjects'))
        await panel.reload()
        await website.bringToFront()
        await tools.first().waitFor()
        assert.equal(postHog.state.authorizeRequests.length, before)
    })

    await step('another project takes one sign-in, and going back takes none', async () => {
        await panel.locator(byDataAttr('toolbar-extension-settings-toggle')).click()
        await screenshot(panel, '5-settings')
        const signIns = postHog.state.authorizeRequests.length

        postHog.state.scopedTeams = [OTHER_TEAM_ID]
        await panel.locator(byDataAttr('toolbar-extension-connect-another')).click()
        await panel.getByText(`Project ${OTHER_TEAM_ID} · `).waitFor()
        await tools.first().waitFor()

        await panel.locator(byDataAttr('toolbar-extension-project')).click()
        await screenshot(panel, '6-projects')
        await panel.getByRole('option', { name: 'Example site' }).click()
        await panel.getByText('Example site · ').waitFor()
        await tools.first().waitFor()
        assert.equal(postHog.state.authorizeRequests.length, signIns + 1)
    })

    await step('nothing logged an error or broke a content security policy', () => {
        assert.deepEqual(postHog.state.problems, [])
        assert.deepEqual(logs, [])
    })

    await step('a second 401 asks to sign in again and stops', async () => {
        const before = postHog.state.tokenRequests.length
        postHog.state.acceptsTokens = false
        await website.reload()
        await connect.waitFor()
        await postHogSettles(before + 1)
        assert.deepEqual(Object.keys(await storedSessions()), [`${postHog.origin}|${OTHER_TEAM_ID}`])
        await screenshot(panel, '7-disconnected')
    })

    await step('no access in the chosen project is explained', async () => {
        await connect.click()
        await panel.getByText("You don't have access to the extension in that project").waitFor()
        await screenshot(panel, '8-no-access')
    })

    await step('a PostHog version that is too old is explained, without another sign-in', async () => {
        postHog.state.acceptsTokens = true
        postHog.state.hasContext = false
        const before = postHog.state.authorizeRequests.length
        await connect.click()
        await panel.getByText('is too old for the extension').waitFor()
        await screenshot(panel, '9-old-posthog')

        await panel.reload()
        await website.bringToFront()
        await panel.getByText('is too old for the extension').waitFor()
        assert.equal(await connect.count(), 0)
        assert.equal(postHog.state.authorizeRequests.length, before + 1)
    })

    async function postHogSettles(expectedTokenRequests) {
        const deadline = Date.now() + 5000
        while (postHog.state.tokenRequests.length < expectedTokenRequests && Date.now() < deadline) {
            await panel.waitForTimeout(100)
        }

        // Long enough for a loop to show itself.
        await panel.waitForTimeout(1500)
        assert.equal(postHog.state.tokenRequests.length, expectedTokenRequests)
    }
} catch (error) {
    for (const [index, page] of browser.pages().entries()) {
        await screenshot(page, `failure-${index}`)
    }

    console.error('Console output:', logs)
    console.error('API requests:', postHog.state.apiRequests)
    throw error
} finally {
    await browser.close()
    postHog.stop()
    site.stop()
    fs.rmSync(profileDir, { recursive: true, force: true })
}
