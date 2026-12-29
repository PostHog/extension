// Loads the built extension in Firefox and uses it against a local mock of PostHog.
//
//   pnpm test:e2e:firefox         builds the extension with a test OAuth client first
//   SCREENSHOTS=<folder>          also saves a picture of each step
//   FIREFOX_VERSION=<version>     downloads this Firefox instead of using the installed one

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { Builder, By, until } from 'selenium-webdriver'
import firefox from 'selenium-webdriver/firefox.js'

import { startMockPostHog } from './mockPostHog.mjs'
import { IMAGE_COLOR, NARROW_PAGE_COLOR, WIDE_PAGE_COLOR, startTestSite } from './testSite.mjs'

const root = path.resolve(import.meta.dirname, '..')
const ADDON_ID = 'extension@posthog.com'
const ADDON_UUID = '11111111-1111-4111-8111-111111111111'
const PANEL_URL = `moz-extension://${ADDON_UUID}/panel.html`
const USAGE_HOST = 'internal-cf.posthog.com'
const TIMEOUT_MS = 10_000
// A capture waits for the page to settle at every width, and for every value of a flag.
const SLOW_TIMEOUT_MS = 60_000
const HEATMAP_WIDTHS = [320, 375, 425, 768, 1024, 1440, 1920]
const NARROW_PAGE_MAX_WIDTH = 500
// Shorter than the consent screen stays open, so a background script that Firefox stops too early fails the sign-in.
const BACKGROUND_IDLE_MS = 1000
const CONSENT_DELAY_MS = 4000

async function step(name, run) {
    await run()
    console.log(`✓ ${name}`)
}

/** Refuses every connection to the internet, and lists the hosts the browser asked for. */
async function startBlockingProxy() {
    const hosts = []
    const server = http.createServer((_request, response) => response.writeHead(502).end())
    server.on('connect', (request, socket) => {
        hosts.push(request.url.split(':')[0])
        socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { port: server.address().port, hosts, stop: () => server.close() }
}

// The published OAuth client is real, so the test uses one of its own.
execFileSync('node', ['scripts/build.mjs'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, EXTENSION_OAUTH_CLIENT_ID: 'https://client.example/metadata.json' },
})

const site = await startTestSite()
const postHog = await startMockPostHog(new URL(site.url).origin)
const proxy = await startBlockingProxy()

const options = new firefox.Options()
    .addArguments('-headless')
    .setPreference('extensions.webextensions.uuids', JSON.stringify({ [ADDON_ID]: ADDON_UUID }))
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

/** Runs in the panel. Rounds the colors, because a JPEG changes them a little. */
async function readPicture(base64) {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)

    const colorAt = (x, y) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3), (c) => (c > 127 ? 255 : 0))
    return { width: bitmap.width, topLeft: colorAt(10, 10), topRight: colorAt(bitmap.width - 10, 10) }
}

/** Runs in the panel. Returns the saved PostHog host, or saves a new one. */
async function uiHostInDatabase(newHost) {
    const finish = (request) =>
        new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
    // Opening a database that doesn't exist yet would create it empty.
    if (!(await indexedDB.databases()).some(({ name }) => name === 'posthog')) {
        return null
    }

    const database = await finish(indexedDB.open('posthog'))
    const store = database.transaction('private', 'readwrite').objectStore('private')
    const host = await finish(newHost ? store.put(newHost, 'posthogUiHost') : store.get('posthogUiHost'))
    database.close()
    return host ?? null
}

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

const find = (name) => driver.wait(until.elementLocated(By.css(`[data-attr="${name}"]`)), TIMEOUT_MS, name)
const findText = (text) => driver.wait(until.elementLocated(By.xpath(`//*[contains(., "${text}")]`)), TIMEOUT_MS, text)

async function waitFor(condition, message, timeoutMs = TIMEOUT_MS) {
    await driver.wait(condition, timeoutMs, message)
}

/** Finds and clicks in one script, because the panel can replace the element in between. */
async function click(name) {
    const selector = `[data-attr="${name}"]`
    await waitFor(
        async () =>
            await driver.executeScript(
                `const element = document.querySelector(arguments[0])
                 element?.click()
                 return Boolean(element)`,
                selector
            ),
        name
    )
}

async function screenshot(name) {
    if (process.env.SCREENSHOTS) {
        fs.mkdirSync(process.env.SCREENSHOTS, { recursive: true })
        fs.writeFileSync(path.join(process.env.SCREENSHOTS, `${name}.png`), await driver.takeScreenshot(), 'base64')
    }
}

try {
    await driver.manage().window().setRect({ width: 500, height: 900 })
    await installExtension(path.join(root, 'dist/firefox'))
    await driver.get(site.url)
    const website = await driver.getWindowHandle()

    await step('a click on the extension button opens and closes the sidebar', async () => {
        const clickButton = async () =>
            await inBrowserWindow(
                `const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs')
                 const extension = ExtensionParent.GlobalManager.getExtension(arguments[0])
                 ExtensionParent.apiManager.global.browserActionFor(extension).triggerAction(window)`,
                ADDON_ID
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
    const panel = (await driver.getAllWindowHandles()).find((handle) => handle !== website)
    await driver.switchTo().window(panel)
    await waitFor(async () => await driver.executeScript('return typeof browser !== "undefined"'), 'the panel loads')

    /** Runs an async function in the panel, which has the extension's API. */
    const inPanel = async (run, ...args) => {
        const { result, error } = await driver.executeAsyncScript(
            `const done = arguments[arguments.length - 1]
             Promise.resolve((${run})(...Array.from(arguments).slice(0, -1))).then(
                 (result) => done({ result }), (error) => done({ error: String(error) }))`,
            ...args
        )
        assert.equal(error, undefined)
        return result
    }

    // WebDriver also shows the tab it switches to, and the panel follows the tab that shows.
    const selectWebsite = async () => await inBrowserWindow('gBrowser.selectedTab = gBrowser.tabs[0]')

    // The panel saves its default host when it starts. A host saved before that would be overwritten.
    await waitFor(async () => Boolean(await inPanel(uiHostInDatabase)), 'the panel saves its default host')
    await inPanel(uiHostInDatabase, postHog.origin)
    await driver.navigate().refresh()
    await selectWebsite()

    await step('the panel asks to connect before it opens any window', async () => {
        await find('toolbar-extension-connect')
        assert.deepEqual([...postHog.state.authorizeRequests, ...postHog.state.apiRequests], [])
        await screenshot('1-signed-out')
    })

    await step('a click signs in, also when the consent screen stays open for long', async () => {
        postHog.state.consentDelayMs = CONSENT_DELAY_MS
        await click('toolbar-extension-connect')
        await driver.sleep(CONSENT_DELAY_MS)
        await find('toolbar-extension-mode-actions')
        assert.equal(postHog.state.tokenRequests.at(-1).grant_type, 'authorization_code')
        assert.ok(!('team_id' in postHog.state.authorizeRequests.at(-1)))
        await screenshot('2-tools')
    })

    await step('the page tools load data through the background script', async () => {
        await click('toolbar-extension-mode-actions')
        await findText('Clicked sign up')
        await screenshot('3-actions')
    })

    await step('saving a heatmap uploads the page at every width', async () => {
        await click('toolbar-extension-mode-heatmap')
        await click('toolbar-extension-heatmap-save')
        await waitFor(() => postHog.state.savedHeatmaps.length > 0, 'the heatmap uploads', SLOW_TIMEOUT_MS)
        await findText('Heatmap saved.')
        await screenshot('4-saved-heatmap')

        const [form] = postHog.state.savedHeatmaps
        assert.deepEqual(form.getAll('widths'), HEATMAP_WIDTHS.map(String))

        for (const [index, image] of form.getAll('images').entries()) {
            const width = HEATMAP_WIDTHS[index]
            const pageColor = width <= NARROW_PAGE_MAX_WIDTH ? NARROW_PAGE_COLOR : WIDE_PAGE_COLOR
            assert.deepEqual(await inPanel(readPicture, Buffer.from(await image.arrayBuffer()).toString('base64')), {
                width,
                topLeft: IMAGE_COLOR,
                topRight: pageColor,
            })
        }
    })

    await step('a flag comparison shows both states and gives the website its flags back', async () => {
        await driver.switchTo().window(website)
        await driver.get(site.urlWithPostHog)
        await driver.switchTo().window(panel)
        await selectWebsite()

        await click('toolbar-extension-mode-flags')
        await click('toolbar-extension-flag-compare')
        await waitFor(
            until.elementLocated(By.css('[data-attr="toolbar-extension-flag-comparison-back"]')),
            'the comparison ends',
            SLOW_TIMEOUT_MS
        )
        await screenshot('5-flag-comparison')

        await driver.switchTo().window(website)
        const flag = await driver.executeScript('return window.posthog.getFeatureFlag("new-checkout")')
        assert.equal(flag, true)
        await driver.get(site.url)
        await driver.switchTo().window(panel)
        await selectWebsite()
    })

    await step('no token reaches the website or the content script', async () => {
        const visible = await inPanel(async (url) => {
            const tab = (await browser.tabs.query({})).find((candidate) => candidate.url === url)
            const [{ result }] = await browser.scripting.executeScript({
                target: { tabId: tab.id },
                func: async () => {
                    const databases = await indexedDB.databases()
                    const stored = await browser.storage.local.get(null)
                    return JSON.stringify({ stored, databases, session: typeof browser.storage.session })
                },
            })
            return result
        }, site.url)
        assert.deepEqual(JSON.parse(visible), {
            stored: {},
            databases: [],
            session: 'undefined',
        })
    })

    await step('an expired token refreshes once, without a window', async () => {
        const before = postHog.state.tokenRequests.length
        postHog.expireTokens()
        await driver.switchTo().window(website)
        await driver.navigate().refresh()
        await driver.switchTo().window(panel)
        await selectWebsite()
        await waitFor(() => postHog.state.tokenRequests.length > before, 'the token refreshes')
        // Long enough for a loop to show itself.
        await driver.sleep(1500)
        assert.equal(postHog.state.tokenRequests.length, before + 1)
        assert.equal(postHog.state.tokenRequests.at(-1).grant_type, 'refresh_token')
    })

    await step('usage data stays off until the person allows it, and stops when they take it back', async () => {
        const setConsent = async (method) => {
            await inBrowserWindow(
                `const { ExtensionPermissions } = ChromeUtils.importESModule('resource://gre/modules/ExtensionPermissions.sys.mjs')
                 const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs')
                 const extension = ExtensionParent.GlobalManager.getExtension(arguments[0])
                 return ExtensionPermissions[arguments[1]](
                     arguments[0], { permissions: [], origins: [], data_collection: ['technicalAndInteraction'] }, extension)`,
                ADDON_ID,
                method
            )
        }

        assert.ok(!proxy.hosts.includes(USAGE_HOST), `asked for ${proxy.hosts}`)

        await setConsent('add')
        await waitFor(() => proxy.hosts.includes(USAGE_HOST), 'usage data starts')

        await setConsent('remove')
        await driver.navigate().refresh()
        await selectWebsite()
        proxy.hosts.length = 0
        await find('toolbar-extension-mode-actions')
        await driver.sleep(1500)
        assert.ok(!proxy.hosts.includes(USAGE_HOST), `asked for ${proxy.hosts}`)
    })

    await step('a second 401 asks to sign in again', async () => {
        postHog.state.acceptsTokens = false
        await driver.switchTo().window(website)
        await driver.navigate().refresh()
        await driver.switchTo().window(panel)
        await selectWebsite()
        await find('toolbar-extension-connect')
    })

    await step('a PostHog version that is too old is explained, without another sign-in', async () => {
        postHog.state.acceptsTokens = true
        postHog.state.hasContext = false
        const before = postHog.state.authorizeRequests.length
        await driver.executeScript('arguments[0].click()', await find('toolbar-extension-connect'))
        await findText('is too old for the extension')
        assert.equal(postHog.state.authorizeRequests.length, before + 1)
    })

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
    postHog.stop()
    proxy.stop()
    site.stop()
}
