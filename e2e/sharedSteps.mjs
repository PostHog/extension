// The steps that every browser takes. Each browser's own file has its driver, and the steps that only it needs.
//
// A driver has `evaluate`, `isShown`, `waitForShown`, `waitForText`, `click`, `chooseProject`, `reloadPanel`,
// `reloadSite`, `openSite`, `goBack` and `screenshot`. A step leaves the panel connected to the first project, unless it says otherwise.

import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

import { USAGE_HOST } from './blockingProxy.mjs'
import { readPrivate, refreshesOnce, step, waitFor } from './harness.mjs'
import { OTHER_TEAM_ID, TEAM_ID } from './mockPostHog.mjs'
import { IMAGE_COLOR, NARROW_PAGE_COLOR, WIDE_PAGE_COLOR } from './testSite.mjs'

const TOOLS = 'mode-actions'
const CONNECT = 'connect'
// Long enough for posthog-js to send what it queued.
const USAGE_SETTLE_MS = 4000
// Long enough for the panel to hear about a new URL.
const URL_SETTLE_MS = 1000
// A capture waits for the page to settle at every width, and for every value of a flag.
const CAPTURE_MS = 60_000
const HEATMAP_WIDTHS = [320, 375, 425, 768, 1024, 1440, 1920]
const NARROW_PAGE_MAX_WIDTH = 500
const MOCK_TOKEN = /(access|refresh)-[0-9a-f]{8}-/

/** The page tools confirm that they stopped. Until then, a click on a tool still counts as a click on the open one. */
async function closesTool(panel) {
    const close = 'close-tool'
    await panel.click(close)
    await waitFor(async () => !(await panel.isShown(close)), 'the tool closes')
}

export async function asksToConnect(panel, { state }) {
    await step('the panel asks to connect, before any request or window', async () => {
        await panel.waitForShown(CONNECT)
        assert.deepEqual([...state.authorizeRequests, ...state.apiRequests], [])
        await panel.screenshot('connect')
    })
}

/** The projects that the extension keeps tokens for. */
const storedProjects = async (panel) => Object.keys((await readPrivate(panel, 'posthogTokens')) ?? {})

export async function refusesTwoProjects(panel, { state }) {
    await step('a token for two projects is refused', async () => {
        state.scopedTeams = [TEAM_ID, 3]
        await panel.click(CONNECT)
        await panel.waitForText('one project at a time')
        await panel.screenshot('not-one-project')
        assert.deepEqual(await storedProjects(panel), [])
        state.scopedTeams = [TEAM_ID]
    })
}

/** `waitForConnected` waits for what the browser shows next. `consentDelayMs` is how long the person takes. */
export async function signsIn(panel, { state, origin }, { consentDelayMs = 0, waitForConnected }) {
    await step('a click signs in to the project the person picks', async () => {
        state.consentDelayMs = consentDelayMs
        await panel.click(CONNECT)
        await sleep(consentDelayMs)
        await waitForConnected()
        state.consentDelayMs = 0

        assert.ok(state.authorizeRequests.every((query) => !('team_id' in query)))
        assert.equal(state.tokenRequests.at(-1).grant_type, 'authorization_code')
        assert.equal(state.apiRequests[0], `GET /api/projects/${TEAM_ID}/extension/context/`)
        assert.deepEqual(await storedProjects(panel), [`${origin}|${TEAM_ID}`])
    })
}

export async function loadsData(panel) {
    await step('the page tools load data through the background', async () => {
        await panel.waitForShown(TOOLS)
        await panel.screenshot('tools')
        await panel.click(TOOLS)
        await panel.waitForText('Clicked sign up')
        await panel.screenshot('actions')
    })
}

/** Runs in the panel. Rounds the colors, because a JPEG changes them a little. */
async function readPicture(base64) {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0)

    const colorAt = (x, y) =>
        Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3), (channel) => (channel > 127 ? 255 : 0))
    return { width: bitmap.width, topLeft: colorAt(10, 10), topRight: colorAt(bitmap.width - 10, 10) }
}

export async function savesHeatmap(panel, { state }) {
    await step('saving a heatmap uploads the page at every width', async () => {
        await panel.click('mode-heatmap')
        await panel.click('heatmap-save')
        await waitFor(() => state.savedHeatmaps.length > 0, 'the heatmap uploads', CAPTURE_MS)
        await panel.waitForText('Heatmap saved.')
        await panel.screenshot('saved-heatmap')

        const [form] = state.savedHeatmaps
        assert.deepEqual(form.getAll('widths'), HEATMAP_WIDTHS.map(String))

        for (const [index, image] of form.getAll('images').entries()) {
            const width = HEATMAP_WIDTHS[index]
            const picture = await panel.evaluate(readPicture, Buffer.from(await image.arrayBuffer()).toString('base64'))
            assert.deepEqual(picture, {
                width,
                topLeft: IMAGE_COLOR,
                topRight: width <= NARROW_PAGE_MAX_WIDTH ? NARROW_PAGE_COLOR : WIDE_PAGE_COLOR,
            })
        }
    })
}

export async function comparesFlag(panel, site) {
    await step('a flag comparison shows both states and leaves no override', async () => {
        await panel.openSite(site.urlWithPostHog)
        await panel.click('mode-flags')
        await panel.click('flag-compare')

        const back = 'flag-comparison-back'
        await waitFor(() => panel.isShown(back), 'the comparison ends', CAPTURE_MS)
        await panel.screenshot('flag-comparison')

        await panel.click(back)
        const clearOverrides = '[data-attr="flags-clear-overrides"]'
        await waitFor(
            () =>
                panel.evaluate(
                    (selector) => !!document.querySelector(selector)?.matches(':disabled, [aria-disabled="true"]'),
                    clearOverrides
                ),
            'no override is left'
        )
        await closesTool(panel)
        await panel.openSite(site.url)
        await panel.waitForShown(TOOLS)
    })
}

/** For the browsers where the store or the install covers usage data. Only Safari's panel asks. */
export async function asksNothingAboutUsageData(panel) {
    await step('the panel leaves the question about usage data to the browser', async () => {
        await panel.waitForShown(TOOLS)
        assert.ok(!(await panel.isShown('usage-data-question')))
    })
}

export async function stylesOverlay(panel, site) {
    await step('border, shadow and translate classes work in the overlay on the website', async () => {
        const readStyles = async (url) => {
            const { tabs, scripting } = globalThis.browser ?? chrome
            const tab = (await tabs.query({})).find((candidate) => candidate.url === url)
            const [{ result }] = await scripting.executeScript({
                target: { tabId: tab.id },
                func: () => {
                    const element = document.createElement('div')
                    element.className = 'border-b shadow-md -translate-y-1/2'
                    document.querySelector('#__POSTHOG_EXTENSION__').shadowRoot.append(element)
                    const { borderBottomStyle, boxShadow, translate } = getComputedStyle(element)
                    element.remove()
                    return borderBottomStyle === 'solid' && boxShadow !== 'none' && translate !== 'none'
                },
            })
            return result
        }

        // The stylesheet of the overlay can still be loading.
        await waitFor(() => panel.evaluate(readStyles, site.url), 'the classes have an effect')
    })
}

export async function hidesTokens(panel, site) {
    await step('no token reaches the website or the content script', async () => {
        const visible = await panel.evaluate(async (url) => {
            const api = globalThis.browser ?? chrome
            const tab = (await api.tabs.query({})).find((candidate) => candidate.url === url)
            const [{ result }] = await api.scripting.executeScript({
                target: { tabId: tab.id },
                func: async () => {
                    const { local, session } = (globalThis.browser ?? chrome).storage
                    const read = async (area) => await area?.get(null).catch(() => 'locked')
                    return JSON.stringify({
                        stored: await read(local),
                        session: (await read(session)) ?? 'locked',
                        databases: await indexedDB.databases(),
                        pageStorage: [{ ...localStorage }, { ...sessionStorage }],
                    })
                },
            })
            return result
        }, site.url)
        const { pageStorage: _, ...extensionStorage } = JSON.parse(visible)
        assert.deepEqual(extensionStorage, { stored: {}, session: 'locked', databases: [] })
        assert.doesNotMatch(visible, MOCK_TOKEN)
    })
}

export async function refreshesExpiredToken(panel, postHog) {
    await step('an expired token refreshes once, without a window', async () => {
        const signIns = postHog.state.authorizeRequests.length
        postHog.expireTokens()
        await refreshesOnce(postHog, panel.reloadSite)
        await panel.waitForShown(TOOLS)
        assert.equal(postHog.state.authorizeRequests.length, signIns)
    })
}

/** `allow` and `refuse` change the answer in the panel or in the browser. */
export async function followsUsageDataAnswer(panel, proxy, { allow, refuse }) {
    const isSent = () => proxy.hosts.includes(USAGE_HOST)

    await step('usage data starts when the person allows it, and stops when they take it back', async () => {
        assert.ok(!isSent(), `asked for ${proxy.hosts}`)
        await allow()
        await waitFor(isSent, 'usage data starts')

        await refuse()
        // The proxy refused what posthog-js sent, which would try again later and when the page closes.
        await sleep(USAGE_SETTLE_MS)
        proxy.hosts.length = 0
        await panel.reloadPanel()
        await panel.click('mode-inspect')
        await sleep(USAGE_SETTLE_MS)
        assert.ok(!isSent(), `asked for ${proxy.hosts}`)
    })
}

/** Leaves the other project connected too. */
export async function switchesProjects(panel, { state }) {
    await step('another project takes one sign-in, and going back takes none', async () => {
        const signIns = state.authorizeRequests.length
        state.scopedTeams = [OTHER_TEAM_ID]
        await panel.click('settings-toggle')
        await panel.waitForShown('connect-another')
        await panel.screenshot('settings')
        await panel.click('connect-another')
        await panel.waitForText(`Project ${OTHER_TEAM_ID} ·`)
        await panel.waitForShown(TOOLS)

        await panel.reloadPanel()
        // The settings start closed, so this waits for the new page.
        await waitFor(async () => !(await panel.isShown('project')), 'the panel loads again')
        await panel.waitForText(`Project ${OTHER_TEAM_ID} ·`)
        await panel.click('settings-toggle')
        await panel.chooseProject('Example site')
        await panel.waitForText('Example site ·')
        await panel.waitForShown(TOOLS)
        assert.equal(state.authorizeRequests.length, signIns + 1)
    })
}

/** Browsers keep the page that the person leaves, with its page tools, and show it again. */
export async function worksAfterBack(panel, site) {
    await step('the tools work on a page that the person comes back to', async () => {
        await panel.openSite(site.urlWithPostHog)
        await panel.click('mode-flags')
        await panel.waitForShown('flag-compare')

        await panel.goBack()
        await panel.click(TOOLS)
        await panel.waitForText('Clicked sign up')
        await closesTool(panel)
    })
}

export async function followsUrlChange(panel) {
    await step('a tool keeps its data when the website changes its URL without loading a page', async () => {
        await panel.click(TOOLS)
        await panel.waitForText('Clicked sign up')

        await panel.evaluate(async () => {
            const { tabs, scripting } = globalThis.browser ?? chrome
            const [tab] = await tabs.query({ url: 'http://127.0.0.1/*' })
            await scripting.executeScript({
                target: { tabId: tab.id },
                func: () => history.pushState(null, '', '/pricing'),
            })
        })
        await sleep(URL_SETTLE_MS)
        await panel.waitForText('Clicked sign up')

        await closesTool(panel)
    })
}

export async function explainsDeniedRequest(panel, { state }) {
    await step('a tool stays open when PostHog refuses a request, and says why', async () => {
        const signIns = state.authorizeRequests.length
        state.deniedPath = 'actions/'
        await panel.reloadSite()
        await panel.click(TOOLS)
        await panel.waitForText("You don't have access to everything")
        await panel.screenshot('denied-request')
        assert.equal(state.authorizeRequests.length, signIns)

        state.deniedPath = null
        await closesTool(panel)
        await panel.reloadSite()
        await panel.waitForShown(TOOLS)
    })
}

/** Needs open settings. */
export async function disconnects(panel, { state }) {
    await step('disconnecting revokes the token and asks to connect again', async () => {
        const connected = await storedProjects(panel)
        await panel.click('disconnect')
        await panel.waitForShown(CONNECT)
        await waitFor(() => state.revokedTokens.length === 1, 'PostHog gets the token to revoke')
        assert.equal((await storedProjects(panel)).length, connected.length - 1)

        state.scopedTeams = [TEAM_ID]
        await panel.click(CONNECT)
        await panel.waitForShown(TOOLS)
    })
}

/** Needs the other project connected too. Leaves the panel without a project, and PostHog refusing every token. */
export async function asksAgainAfterSecond401(panel, postHog) {
    await step('a second 401 asks to connect again and stops', async () => {
        postHog.state.acceptsTokens = false
        await refreshesOnce(postHog, panel.reloadSite)
        await panel.waitForShown(CONNECT)
        assert.deepEqual(await storedProjects(panel), [`${postHog.origin}|${OTHER_TEAM_ID}`])
        await panel.screenshot('disconnected')
    })
}

/** Needs a PostHog that refuses every token. */
export async function explainsNoAccess(panel) {
    await step('no access in the chosen project is explained', async () => {
        await panel.click(CONNECT)
        await panel.waitForText("You don't have access to the extension in that project")
        await panel.screenshot('no-access')
    })
}

/** Needs a panel without a project. */
export async function explainsOldPostHog(panel, { state }) {
    await step('a PostHog version that is too old is explained, without another sign-in', async () => {
        const signIns = state.authorizeRequests.length
        state.acceptsTokens = true
        state.hasContext = false
        await panel.click(CONNECT)
        await panel.waitForText('is too old for the extension')
        await panel.screenshot('old-posthog')

        await panel.reloadPanel()
        await panel.waitForText('is too old for the extension')
        assert.ok(!(await panel.isShown(CONNECT)))
        assert.equal(state.authorizeRequests.length, signIns + 1)
    })
}
