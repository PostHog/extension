// Loads the built extension in Chromium and uses it against a local mock of PostHog.
//
//   pnpm test:e2e:chrome          builds the extension with a test OAuth client first
//   SCREENSHOTS=<folder>          also saves a picture of each step
//   COLOR_SCHEME=dark             uses the dark theme
//   CHROMIUM_PATH=<executable>    uses this browser instead of the one Playwright installs

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { launchWithExtension } from './chromium.mjs'
import { distDir, screenshotPath, startTest, step } from './harness.mjs'
import { OTHER_TEAM_ID, TEAM_ID } from './mockPostHog.mjs'
import {
    asksAgainAfterSecond401,
    asksToConnect,
    explainsNoAccess,
    explainsOldPostHog,
    loadsData,
    refreshesExpiredToken,
    signsIn,
    switchesProjects,
} from './sharedSteps.mjs'

const PANEL_WIDTH = 400

const { site, postHog, stop } = await startTest()
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posthog-extension-e2e-'))
const { browser, worker, extensionId } = await launchWithExtension(profileDir, distDir('chrome'), {
    colorScheme: process.env.COLOR_SCHEME === 'dark' ? 'dark' : 'light',
    viewport: { width: PANEL_WIDTH, height: 800 },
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
    const file = screenshotPath(name)
    if (file) {
        await page.screenshot({ path: file })
    }
}

try {
    await worker.evaluate(async (uiHost) => await chrome.storage.local.set({ posthogUiHost: uiHost }), postHog.origin)

    const website = await browser.newPage()
    watchLogs(website, 'website')
    await website.goto(site.url)

    // Chrome opens a side panel only for a click on its own toolbar, so the panel runs in a tab of the same window.
    const page = await browser.newPage()
    watchLogs(page, 'panel')
    await page.goto(`chrome-extension://${extensionId}/panel.html`)
    await website.bringToFront()

    const find = (name) => page.locator(`[data-attr="${name}"]`)
    const panel = {
        isShown: async (name) => (await find(name).count()) > 0,
        waitForShown: async (name) => await find(name).waitFor(),
        waitForText: async (text) => await page.getByText(text).first().waitFor(),
        click: async (name) => await find(name).click(),
        chooseProject: async (name) => {
            await find('toolbar-extension-project').click()
            await screenshot(page, 'projects')
            await page.getByRole('option', { name }).click()
        },
        reloadPanel: async () => {
            await page.reload()
            await website.bringToFront()
        },
        reloadSite: async () => await website.reload(),
        screenshot: async (name) => await screenshot(page, name),
    }
    const storedSessions = async () =>
        await worker.evaluate(async () => (await chrome.storage.local.get('posthogToolbarTokens')).posthogToolbarTokens)

    await asksToConnect(panel, postHog)

    await step('a token for two projects is refused', async () => {
        postHog.state.scopedTeams = [TEAM_ID, 3]
        await panel.click('toolbar-extension-connect')
        await panel.waitForText('one project at a time')
        assert.equal(await storedSessions(), undefined)
        await panel.screenshot('not-one-project')
        postHog.state.scopedTeams = [TEAM_ID]
    })

    await signsIn(panel, postHog, {
        waitForConnected: async () => await panel.waitForShown('toolbar-extension-mode-actions'),
    })

    await step('the tools start on the page, and the session is stored for the project', async () => {
        await website.locator('#__POSTHOG_TOOLBAR_EXTENSION__').waitFor({ state: 'attached' })
        assert.deepEqual(Object.keys(await storedSessions()), [`${postHog.origin}|${TEAM_ID}`])
    })

    await loadsData(panel)
    await screenshot(website, 'website')

    // Chrome keeps the tokens in `storage.local`, and locks it for content scripts.
    await step('no token reaches the website or the content script', async () => {
        const [{ accessToken }] = Object.values(await storedSessions())
        assert.ok(accessToken)
        const visible = await worker.evaluate(async () => {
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
        assert.ok(visible.includes('Error'), `the content script can read storage: ${visible}`)
        assert.ok(!visible.includes(accessToken))
    })

    await refreshesExpiredToken(panel, postHog)

    // Only Chrome had a release that didn't store the connected projects.
    await step('a person who connected with an older version stays connected', async () => {
        const before = postHog.state.authorizeRequests.length
        await worker.evaluate(async () => await chrome.storage.local.remove('posthogConnectedProjects'))
        await panel.reloadPanel()
        await panel.waitForShown('toolbar-extension-mode-actions')
        assert.equal(postHog.state.authorizeRequests.length, before)
    })

    await switchesProjects(panel, postHog)

    await step('nothing logged an error or broke a content security policy', () => {
        assert.deepEqual(postHog.state.problems, [])
        assert.deepEqual(logs, [])
    })

    await asksAgainAfterSecond401(panel, postHog)

    await step('the session of the other project stays', async () => {
        assert.deepEqual(Object.keys(await storedSessions()), [`${postHog.origin}|${OTHER_TEAM_ID}`])
    })

    await explainsNoAccess(panel)
    await explainsOldPostHog(panel, postHog)
} catch (error) {
    for (const [index, page] of browser.pages().entries()) {
        await screenshot(page, `failure-${index}`)
    }

    console.error('Console output:', logs)
    console.error('API requests:', postHog.state.apiRequests)
    throw error
} finally {
    await browser.close()
    stop()
    fs.rmSync(profileDir, { recursive: true, force: true })
}
