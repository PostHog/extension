// Runs the built extension in WebKit's extension engine, the one Safari uses, against a local mock of PostHog.
//
//   pnpm test:e2e:safari          builds the extension with a test OAuth client first
//   SCREENSHOTS=<folder>          also saves a picture of each step
//
// It needs macOS 15.4 or later and Apple's command line tools. Nothing changes in the Safari on this computer.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { USAGE_HOST } from './blockingProxy.mjs'
import { distDir, screenshotPath, scriptedPanel, startTest, step, pointAtMockPostHog, waitFor } from './harness.mjs'
import { OTHER_TEAM_ID } from './mockPostHog.mjs'
import { startSafariHost } from './safari/browser.mjs'
import {
    asksAgainAfterSecond401,
    asksToConnect,
    comparesFlag,
    disconnects,
    explainsDeniedRequest,
    explainsNoAccess,
    explainsOldPostHog,
    followsUrlChange,
    followsUsageDataAnswer,
    hidesTokens,
    loadsData,
    refreshesExpiredToken,
    refusesTwoProjects,
    savesHeatmap,
    signsIn,
    switchesProjects,
    worksAfterBack,
} from './sharedSteps.mjs'

const NARROW_WIDTH = 320
// Longer than WebKit lets an idle background page live, so the sign-in ends in a new one.
const CONSENT_DELAY_MS = 35_000
// Long enough for posthog-js to send what it queued.
const USAGE_SETTLE_MS = 4000

if (process.platform !== 'darwin') {
    console.log('Skipped: the Safari test needs macOS.')
    process.exit(0)
}

const { site, postHog, proxy, stop } = await startTest({
    // A picture of the page starts as a `data:` image. Only WebKit applies the policy of the website to the images of an
    // extension, so there the website must allow it.
    imageSources: "'self' data:",
})
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posthog-extension-safari-'))
const safari = startSafariHost(outDir)

const tabs = async () => await safari.run('tabs')
const evaluateIn = async (tab, run, ...args) =>
    await safari.run('evaluate', { tab, script: `return await (${run})(...args)`, args: { args } })

let panelTab
const inPanel = async (run, ...args) => await evaluateIn(panelTab, run, ...args)

/** Runs in the panel. Notes how it follows the tab and connects to the page, to explain a failure that is rare. */
function recordConnection() {
    const steps = (globalThis.connectionSteps = [])
    const note = (...details) =>
        steps.push([Math.round(performance.now()), ...details.map((detail) => JSON.stringify(detail))].join(' '))
    const { scripting, tabs } = browser
    const { executeScript } = scripting
    const { connect } = tabs

    tabs.onUpdated.addListener((id, change) => note('tab updated', id, change))

    scripting.executeScript = async (injection) => {
        const what = injection.files ?? injection.args
        note('script starts', what)
        try {
            const frames = await executeScript.call(scripting, injection)
            note('script ends', what, frames?.[0]?.result)
            return frames
        } catch (error) {
            note('script fails', what, String(error))
            throw error
        }
    }

    tabs.connect = (...args) => {
        const port = connect.apply(tabs, args)
        note('port opens')
        // Only the names of what the page sends, because a state holds everything the tools show.
        port.onMessage.addListener(({ type, patch }) => note('page sends', type, Object.keys(patch ?? {})))
        port.onDisconnect.addListener(() => note('port closes'))
        return port
    }
}

async function screenshot(tab, name) {
    const file = screenshotPath(name)
    if (file) {
        await safari.run('screenshot', { tab, path: file })
    }
}

/** Saves the panel at the width of a small window, in both themes. */
async function screenshotLooks(name) {
    if (!screenshotPath(name)) {
        return
    }

    for (const dark of [false, true]) {
        await safari.run('setLook', { tab: panelTab, dark, width: NARROW_WIDTH })
        await sleep(300)
        // WebKit doesn't run the color transitions of a window that isn't on screen.
        await inPanel(() => {
            for (const animation of document.getAnimations()) {
                if (animation instanceof CSSTransition) {
                    animation.finish()
                }
            }
        })
        await screenshot(panelTab, `${name}-${dark ? 'dark' : 'light'}`)
    }
}

try {
    await safari.run('useProxy', { port: proxy.port })
    await safari.run('load', { path: distDir('safari') })

    await step('WebKit accepts the manifest and starts the background page', async () => {
        assert.deepEqual(await safari.run('errors'), [])
    })

    const website = await safari.run('open', { url: site.url })
    const isPanel = ({ url }) => url.includes('/panel.html')
    /** WebKit starts to load and returns, so this waits until another document finished. */
    const loadWebsite = async (command, options) => {
        await evaluateIn(website, () => void (globalThis.isOldDocument = true))
        await safari.run(command, { tab: website, ...options })
        await waitFor(
            async () =>
                await evaluateIn(website, () => !globalThis.isOldDocument && document.readyState === 'complete'),
            'the website loads'
        )
    }

    const panel = {
        ...scriptedPanel(inPanel),
        reloadPanel: async () => await safari.run('reload', { tab: panelTab }),
        reloadSite: async () => await loadWebsite('reload'),
        openSite: async (url) => await loadWebsite('navigate', { url }),
        goBack: async () => await safari.run('goBack', { tab: website }),
        screenshot: screenshotLooks,
    }

    const openPanel = async () => {
        await safari.run('clickExtensionButton', { tab: website })
        await safari.run('clickExtensionButton', { tab: website })
        panelTab = (await waitFor(async () => (await tabs()).find(isPanel), 'the panel opens')).id
        await waitFor(() => inPanel(() => document.readyState === 'complete'), 'the panel loads')
    }

    await step('a double click on the extension button opens the panel once, in its own window', async () => {
        await openPanel()

        await safari.run('clickExtensionButton', { tab: website })
        await waitFor(async () => (await tabs()).find(isPanel).focused, 'the panel comes to the front')
        assert.equal((await tabs()).filter(isPanel).length, 1)
    })

    const allowedOrigins = async () =>
        (await inPanel(async () => (await browser.permissions.getAll()).origins)).toSorted()

    // Only Safari starts without access to any site.
    await step('a fresh install asks for access to PostHog only', async () => {
        await panel.waitForShown('toolbar-extension-allow-host')
        assert.deepEqual(await allowedOrigins(), [])
        await panel.screenshot('access')

        await pointAtMockPostHog(panel, postHog)
        await waitFor(
            () =>
                inPanel(
                    () => !!document.querySelector('button') && !document.body.innerText.includes('us.posthog.com')
                ),
            'the panel uses the saved host'
        )
        await panel.click('toolbar-extension-allow-host')
        await panel.waitForShown('toolbar-extension-connect')
        // The test ends the sign-in on the mock of PostHog, and a published build on posthog.com.
        assert.deepEqual(await allowedOrigins(), ['http://localhost/*'])
    })

    await asksToConnect(panel, postHog)
    assert.equal((await tabs()).length, 2)
    await refusesTwoProjects(panel, postHog)

    // Safari has no `identity`, so the extension opens and watches the window itself.
    await step('closing the sign-in window cancels the sign-in', async () => {
        const tokenRequests = postHog.state.tokenRequests.length
        const known = new Set((await tabs()).map(({ id }) => id))
        postHog.state.consentDelayMs = CONSENT_DELAY_MS
        await panel.click('toolbar-extension-connect')
        const signIn = await waitFor(
            async () => (await tabs()).find(({ id }) => !known.has(id)),
            'the sign-in window opens'
        )
        assert.ok(signIn.popup)
        await safari.run('close', { tab: signIn.id })
        await panel.waitForText('closed before it finished')
        assert.equal(postHog.state.tokenRequests.length, tokenRequests)
    })

    await signsIn(panel, postHog, {
        consentDelayMs: CONSENT_DELAY_MS,
        waitForConnected: async () => await panel.waitForShown('toolbar-extension-allow-sites'),
    })

    await step('the panel asks for the websites of the project, and only for them', async () => {
        // The sign-in window closed, and the panel's own window stays.
        assert.equal((await tabs()).filter(({ popup }) => popup).length, 1)
        await panel.waitForText('Example site')
        // No pattern covers this one without other people's websites.
        await panel.waitForText("can't ask for access to https://*example.org")
        await panel.screenshot('sites')
        await panel.click('toolbar-extension-allow-sites')
        await panel.waitForShown('toolbar-extension-mode-actions')
        assert.deepEqual(await allowedOrigins(), ['http://127.0.0.1/*', 'http://localhost/*'])
    })

    await loadsData(panel)
    await screenshot(website, 'website')
    await hidesTokens(panel, site)

    await step('WebKit gives the website no more of `browser` than messages to extensions', async () => {
        assert.equal(await evaluateIn(website, () => typeof globalThis.browser?.storage), 'undefined')
    })

    await refreshesExpiredToken(panel, postHog)
    await savesHeatmap(panel, postHog)
    await comparesFlag(panel, site)
    await inPanel(recordConnection)
    await worksAfterBack(panel, site)
    await followsUrlChange(panel)
    await explainsDeniedRequest(panel, postHog)

    // Only Safari's panel has a window of its own, so the panel follows the tabs of another window.
    await step('the panel follows the active tab of its window', async () => {
        const other = await safari.run('open', { url: site.url.replace('127.0.0.1', 'localhost') })
        await panel.waitForText('localhost')
        await panel.waitForShown('toolbar-extension-authorized-urls')
        await safari.run('close', { tab: other })
        await panel.waitForShown('toolbar-extension-mode-actions')

        // Safari hides the URL of a site without access, and the proxy keeps this one from loading.
        const hidden = await safari.run('open', { url: 'https://hidden.example' })
        await panel.waitForText('The tools run only on the authorized URLs')
        await panel.screenshot('hidden-website')
        await safari.run('close', { tab: hidden })
        await panel.waitForShown('toolbar-extension-mode-actions')
    })

    // Only in Safari does the panel ask for usage data itself.
    await step('nothing is sent before an answer, or after a no, and the tools work', async () => {
        await panel.waitForShown('toolbar-extension-usage-data-question')
        await panel.screenshot('usage-data-question')
        await sleep(USAGE_SETTLE_MS)
        assert.ok(!proxy.hosts.includes(USAGE_HOST))

        await panel.click('toolbar-extension-decline-usage-data')
        await waitFor(
            async () => !(await panel.isShown('toolbar-extension-usage-data-question')),
            'the question goes away'
        )
        await panel.reloadPanel()
        await panel.click('toolbar-extension-mode-actions')
        await panel.waitForText('Clicked sign up')
        assert.ok(!(await panel.isShown('toolbar-extension-usage-data-question')))
        await sleep(USAGE_SETTLE_MS)
        assert.ok(!proxy.hosts.includes(USAGE_HOST))
    })

    await panel.click('toolbar-extension-settings-toggle')
    await panel.waitForShown('toolbar-extension-usage-data')
    await panel.screenshot('usage-data-setting')
    const changeSetting = async () => await panel.click('toolbar-extension-usage-data')
    await followsUsageDataAnswer(panel, proxy, { allow: changeSetting, refuse: changeSetting })

    await switchesProjects(panel, postHog)
    // In the other browsers the sign-in window belongs to the browser, and the panel can't end it either.
    await step('a sign-in goes on when the panel closes', async () => {
        const { state } = postHog
        Object.assign(state, { scopedTeams: [OTHER_TEAM_ID], consentDelayMs: CONSENT_DELAY_MS })
        const signIns = state.authorizeRequests.length
        await panel.click('toolbar-extension-connect-another')
        await waitFor(() => state.authorizeRequests.length > signIns, 'the consent screen opens')
        await safari.run('close', { tab: panelTab })
        await sleep(CONSENT_DELAY_MS)
        state.consentDelayMs = 0

        await openPanel()
        await panel.waitForText(`Project ${OTHER_TEAM_ID} ·`)
        await panel.click('toolbar-extension-settings-toggle')
        await panel.chooseProject('Example site')
        await panel.waitForText('Example site ·')
        await panel.waitForShown('toolbar-extension-mode-actions')
    })

    // The step before it opened a new panel.
    await inPanel(recordConnection)
    await disconnects(panel, postHog)
    await asksAgainAfterSecond401(panel, postHog)
    await explainsNoAccess(panel)
    await explainsOldPostHog(panel, postHog)

    await step('the panel closes with the window it follows', async () => {
        await safari.run('close', { tab: website })
        await waitFor(async () => (await tabs()).length === 0, 'the panel closes')
    })

    assert.deepEqual(postHog.state.problems, [])
} catch (error) {
    await screenshot(panelTab, 'failure').catch(() => undefined)
    console.error('Tabs:', await tabs().catch(() => undefined))
    console.error('Panel:', await inPanel(() => document.body.innerText).catch(() => undefined))
    console.error('API requests:', postHog.state.apiRequests)
    const steps = await inPanel(() => globalThis.connectionSteps?.join('\n')).catch(() => undefined)
    console.error(`Connection steps:\n${steps}`)
    throw error
} finally {
    safari.stop()
    stop()
    fs.rmSync(outDir, { recursive: true, force: true })
}
