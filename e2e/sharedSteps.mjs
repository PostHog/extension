// The steps that every browser takes. Each browser's own file has its driver, and the steps that only it needs.
//
// A driver has `isShown`, `waitForShown`, `waitForText`, `click`, `chooseProject`, `reloadPanel`, `reloadSite` and
// `screenshot`. A step leaves the panel connected to the first project, unless it says otherwise.

import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

import { USAGE_HOST } from './blockingProxy.mjs'
import { refreshesOnce, step, waitFor } from './harness.mjs'
import { OTHER_TEAM_ID, TEAM_ID } from './mockPostHog.mjs'

const TOOLS = 'toolbar-extension-mode-actions'
const CONNECT = 'toolbar-extension-connect'
// Long enough for posthog-js to send what it queued.
const USAGE_SETTLE_MS = 4000

export async function asksToConnect(panel, { state }) {
    await step('the panel asks to connect, before any request or window', async () => {
        await panel.waitForShown(CONNECT)
        assert.deepEqual([...state.authorizeRequests, ...state.apiRequests], [])
        await panel.screenshot('connect')
    })
}

/** `waitForConnected` waits for what the browser shows next. `consentDelayMs` is how long the person takes. */
export async function signsIn(panel, { state }, { consentDelayMs = 0, waitForConnected }) {
    await step('a click signs in to the project the person picks', async () => {
        state.consentDelayMs = consentDelayMs
        await panel.click(CONNECT)
        await sleep(consentDelayMs)
        await waitForConnected()
        state.consentDelayMs = 0

        assert.ok(state.authorizeRequests.every((query) => !('team_id' in query)))
        assert.equal(state.tokenRequests.at(-1).grant_type, 'authorization_code')
        assert.equal(state.apiRequests[0], `GET /api/projects/${TEAM_ID}/extension/context/`)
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

/**
 * For a browser that can't lock `storage.local`, where the tokens are in IndexedDB. `evaluate` runs a function in the
 * panel.
 */
export async function hidesTokens(evaluate, site, postHog) {
    await step('no token reaches the website or the content script', async () => {
        const visible = await evaluate(async (url) => {
            const tab = (await browser.tabs.query({})).find((candidate) => candidate.url === url)
            const [{ result }] = await browser.scripting.executeScript({
                target: { tabId: tab.id },
                func: async () =>
                    JSON.stringify({
                        stored: await browser.storage.local.get(null),
                        databases: await indexedDB.databases(),
                        session: typeof browser.storage.session,
                    }),
            })
            return result
        }, site.url)
        assert.deepEqual(JSON.parse(visible), {
            stored: { posthogUiHost: postHog.origin },
            databases: [],
            session: 'undefined',
        })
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
        await panel.click('toolbar-extension-mode-inspect')
        await sleep(USAGE_SETTLE_MS)
        assert.ok(!isSent(), `asked for ${proxy.hosts}`)
    })
}

/** Leaves the other project connected too. */
export async function switchesProjects(panel, { state }) {
    await step('another project takes one sign-in, and going back takes none', async () => {
        const signIns = state.authorizeRequests.length
        state.scopedTeams = [OTHER_TEAM_ID]
        await panel.click('toolbar-extension-settings-toggle')
        await panel.waitForShown('toolbar-extension-connect-another')
        await panel.screenshot('settings')
        await panel.click('toolbar-extension-connect-another')
        await panel.waitForText(`Project ${OTHER_TEAM_ID} ·`)
        await panel.waitForShown(TOOLS)

        await panel.reloadPanel()
        // The settings start closed, so this waits for the new page.
        await waitFor(async () => !(await panel.isShown('toolbar-extension-project')), 'the panel loads again')
        await panel.waitForText(`Project ${OTHER_TEAM_ID} ·`)
        await panel.click('toolbar-extension-settings-toggle')
        await panel.chooseProject('Example site')
        await panel.waitForText('Example site ·')
        await panel.waitForShown(TOOLS)
        assert.equal(state.authorizeRequests.length, signIns + 1)
    })
}

/** Leaves the panel without a project, and PostHog refusing every token. */
export async function asksAgainAfterSecond401(panel, postHog) {
    await step('a second 401 asks to connect again and stops', async () => {
        postHog.state.acceptsTokens = false
        await refreshesOnce(postHog, panel.reloadSite)
        await panel.waitForShown(CONNECT)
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
