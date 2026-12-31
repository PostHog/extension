// Loads the built extension in Firefox and uses it against a local mock of PostHog.
//
//   pnpm test:e2e:firefox         builds the extension with a test OAuth client first
//   SCREENSHOTS=<folder>          also saves a picture of each step
//   FIREFOX_VERSION=<version>     downloads this Firefox instead of using the installed one

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Builder } from 'selenium-webdriver'
import firefox from 'selenium-webdriver/firefox.js'

import { FIREFOX_ADDON_ID } from '../scripts/manifest.mjs'
import { distDir, screenshotPath, scriptedPanel, startTest, step, pointAtMockPostHog, waitFor } from './harness.mjs'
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
    followsUsageDataAnswer,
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

const ADDON_UUID = '11111111-1111-4111-8111-111111111111'
const PANEL_URL = `moz-extension://${ADDON_UUID}/panel.html`
// Shorter than the consent screen stays open, so a background script that Firefox stops too early fails the sign-in.
const BACKGROUND_IDLE_MS = 1000
const CONSENT_DELAY_MS = 4000

const { site, postHog, proxy, stop } = await startTest()

const options = new firefox.Options()
    .addArguments('-headless')
    .setPreference('extensions.webextensions.uuids', JSON.stringify({ [FIREFOX_ADDON_ID]: ADDON_UUID }))
    .setPreference('extensions.background.idle.timeout', BACKGROUND_IDLE_MS)
    .setPreference('network.proxy.type', 1)
    .setPreference('network.proxy.ssl', '127.0.0.1')
    .setPreference('network.proxy.ssl_port', proxy.port)

const driver = await new Builder()
    .forBrowser('firefox', process.env.FIREFOX_VERSION)
    .setFirefoxOptions(options)
    // Lets the test use the browser's own window, for example to click the extension's button.
    .setFirefoxService(new firefox.ServiceBuilder().addArguments('--allow-system-access'))
    .build()

console.log(`Firefox ${(await driver.getCapabilities()).getBrowserVersion()}`)

/** Runs a script with the browser's own privileges. */
async function inBrowserWindow(script, ...args) {
    await driver.setContext(firefox.Context.CHROME)
    try {
        return await driver.executeScript(script, ...args)
    } finally {
        await driver.setContext(firefox.Context.CONTENT)
    }
}

/** WebDriver's own command packs the folder into a file, and Firefox before 152 can't load content scripts from it. */
async function installExtension(folder) {
    await inBrowserWindow(
        `const { AddonManager } = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs')
         const { FileUtils } = ChromeUtils.importESModule('resource://gre/modules/FileUtils.sys.mjs')
         return AddonManager.installTemporaryAddon(new FileUtils.File(arguments[0])).then(() => null)`,
        folder
    )
}

const extensionErrors = async () =>
    await inBrowserWindow(
        `return Services.console.getMessageArray().map(String).filter((message) => message.includes('moz-extension:'))`
    )

/** Runs a function in the panel, which has the extension's API. */
const inPanel = async (run, ...args) => await driver.executeScript(`return (${run})(...arguments)`, ...args)

async function screenshot(name) {
    const file = screenshotPath(name)
    if (file) {
        fs.writeFileSync(file, await driver.takeScreenshot(), 'base64')
    }
}

try {
    await driver.manage().window().setRect({ width: 500, height: 900 })
    await installExtension(distDir('firefox'))
    await driver.get(site.url)
    const website = await driver.getWindowHandle()

    await step('a click on the extension button opens and closes the sidebar', async () => {
        const clickButton = async () =>
            await inBrowserWindow(
                `const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs')
                 const extension = ExtensionParent.GlobalManager.getExtension(arguments[0])
                 ExtensionParent.apiManager.global.browserActionFor(extension).triggerAction(window)`,
                FIREFOX_ADDON_ID
            )
        const openSidebar = async () =>
            await inBrowserWindow('return SidebarController.isOpen && SidebarController.currentID')
        assert.equal(await openSidebar(), false)
        await clickButton()
        await waitFor(async () => String(await openSidebar()).includes('posthog'), 'the sidebar opens')
        await clickButton()
        await waitFor(async () => (await openSidebar()) === false, 'the sidebar closes')
    })

    // WebDriver can't reach into the sidebar, so the panel runs in a tab of the same window.
    await inBrowserWindow(
        'gBrowser.addTab(arguments[0], { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() })',
        PANEL_URL
    )
    await waitFor(async () => (await driver.getAllWindowHandles()).length === 2, 'the panel opens')
    const panelTab = (await driver.getAllWindowHandles()).find((handle) => handle !== website)
    await driver.switchTo().window(panelTab)
    await waitFor(async () => await inPanel(() => typeof browser !== 'undefined'), 'the panel loads')

    // WebDriver also shows the tab it switches to, and the panel follows the tab that shows.
    const selectWebsite = async () => await inBrowserWindow('gBrowser.selectedTab = gBrowser.tabs[0]')

    // The panel shows another tab for a moment and connects again, so a step about its connection can't use this.
    const onWebsite = async (run) => {
        await driver.switchTo().window(website)
        await run()
        await driver.switchTo().window(panelTab)
        await selectWebsite()
    }

    const panel = {
        ...scriptedPanel(inPanel),
        reloadPanel: async () => {
            await driver.navigate().refresh()
            await selectWebsite()
        },
        reloadSite: async () => await onWebsite(async () => await driver.navigate().refresh()),
        openSite: async (url) => {
            await inBrowserWindow(
                `gBrowser.tabs[0].linkedBrowser.loadURI(Services.io.newURI(arguments[0]), {
                    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
                })`,
                url
            )
            await waitFor(
                async () =>
                    await inBrowserWindow(
                        `const [tab] = gBrowser.tabs
                         return tab.linkedBrowser.currentURI.spec === arguments[0] && !tab.hasAttribute('busy')`,
                        url
                    ),
                'the website loads'
            )
        },
        goBack: async () => await inBrowserWindow('gBrowser.tabs[0].linkedBrowser.goBack()'),
        screenshot,
    }

    await pointAtMockPostHog(panel, postHog)
    await asksToConnect(panel, postHog)
    await refusesTwoProjects(panel, postHog)
    await signsIn(panel, postHog, {
        consentDelayMs: CONSENT_DELAY_MS,
        waitForConnected: async () => await panel.waitForShown('mode-actions'),
    })
    await loadsData(panel)
    await asksNothingAboutUsageData(panel)
    await stylesOverlay(panel, site)
    await hidesTokens(panel, site)
    await refreshesExpiredToken(panel, postHog)
    await savesHeatmap(panel, postHog)
    await comparesFlag(panel, site)
    await worksAfterBack(panel, site)
    await followsUrlChange(panel)
    await explainsDeniedRequest(panel, postHog)

    // Firefox asks for usage data itself, when a person installs the extension and in its settings.
    const setConsent = async (method) =>
        await inBrowserWindow(
            `const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs')
             const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs')
             const extension = ExtensionParent.GlobalManager.getExtension(arguments[0])
             return ExtensionPermissions[arguments[1]](
                 arguments[0], { permissions: [], origins: [], data_collection: ['technicalAndInteraction'] }, extension)`,
            FIREFOX_ADDON_ID,
            method
        )
    await followsUsageDataAnswer(panel, proxy, {
        allow: async () => await setConsent('add'),
        refuse: async () => await setConsent('remove'),
    })

    await switchesProjects(panel, postHog)
    await disconnects(panel, postHog)
    await asksAgainAfterSecond401(panel, postHog)
    await explainsNoAccess(panel)
    await explainsOldPostHog(panel, postHog)

    assert.deepEqual(postHog.state.problems, [])
} catch (error) {
    await screenshot('failure').catch(() => undefined)
    const shown = await driver.executeScript('return document.body.innerText').catch(() => 'unknown')
    console.error('The page shows:', shown)
    console.error('API requests:', postHog.state.apiRequests)
    console.error('Extension errors:', await extensionErrors())
    throw error
} finally {
    await driver.quit()
    stop()
}
