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
import { distDir, screenshotPath, startTest, step, pointAtMockPostHog } from './harness.mjs'
import {
    asksAgainAfterSecond401,
    asksNothingAboutUsageData,
    asksToConnect,
    comparesFlag,
    disconnects,
    explainsDeniedRequest,
    explainsNoAccess,
    explainsOldPostHog,
    followsUrlChange,
    hidesTokens,
    loadsData,
    refreshesExpiredToken,
    refusesTwoProjects,
    savesHeatmap,
    signsIn,
    stylesOverlay,
    switchesProjects,
    worksAfterBack,
} from './sharedSteps.mjs'

const PANEL_WIDTH = 400

const { site, postHog, stop } = await startTest()
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posthog-extension-e2e-'))
const { browser, extensionId } = await launchWithExtension(profileDir, distDir('chrome'), {
    colorScheme: process.env.COLOR_SCHEME === 'dark' ? 'dark' : 'light',
    viewport: { width: PANEL_WIDTH, height: 800 },
    // Playwright turns off the cache that shows a page again after Back.
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
})

// The extension reports its own usage to PostHog, which a test must not do.
await browser.route(/^https:/, (route) => route.fulfill({ json: {} }))

const EXPECTED_LOGS = [
    // posthog-js warns about how the extension sets it up, which is on purpose.
    '[PostHog.js]',
    // The connection to a page closes when the person leaves it.
    'Unchecked runtime.lastError: The page keeping the extension port is moved into back/forward cache',
]
const logs = []
const watchLogs = (page, name) => {
    page.on('pageerror', (error) => logs.push(`${name}: ${error.message}`))
    page.on('console', (message) => {
        const isProblem = message.type() === 'error' || message.type() === 'warning'
        if (isProblem && !EXPECTED_LOGS.some((start) => message.text().startsWith(start))) {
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
        evaluate: async (run, arg) => await page.evaluate(run, arg),
        isShown: async (name) => (await find(name).count()) > 0,
        waitForShown: async (name) => await find(name).waitFor(),
        waitForText: async (text) => await page.getByText(text).first().waitFor(),
        click: async (name) => await find(name).click(),
        chooseProject: async (name) => {
            await find('project').click()
            await screenshot(page, 'projects')
            await page.getByRole('option', { name }).click()
        },
        reloadPanel: async () => {
            await page.reload()
            await website.bringToFront()
        },
        reloadSite: async () => await website.reload(),
        openSite: async (url) => await website.goto(url),
        // A page from the cache doesn't load again.
        goBack: async () => await website.goBack({ waitUntil: 'commit' }),
        screenshot: async (name) => await screenshot(page, name),
    }

    await pointAtMockPostHog(panel, postHog)
    await asksToConnect(panel, postHog)
    await refusesTwoProjects(panel, postHog)
    await signsIn(panel, postHog, {
        waitForConnected: async () => await panel.waitForShown('mode-actions'),
    })

    await step('the page tools start on the page', async () => {
        await website.locator('#__POSTHOG_EXTENSION__').waitFor({ state: 'attached' })
    })

    await loadsData(panel)
    await screenshot(website, 'website')

    await asksNothingAboutUsageData(panel)
    await stylesOverlay(panel, site)
    await hidesTokens(panel, site)
    await refreshesExpiredToken(panel, postHog)

    await savesHeatmap(panel, postHog)
    await comparesFlag(panel, site)
    await worksAfterBack(panel, site)
    await followsUrlChange(panel)
    await switchesProjects(panel, postHog)
    await step('nothing logged an error or broke a content security policy', () => {
        assert.deepEqual(postHog.state.problems, [])
        assert.deepEqual(logs, [])
    })

    await disconnects(panel, postHog)
    await explainsDeniedRequest(panel, postHog)
    await asksAgainAfterSecond401(panel, postHog)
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
