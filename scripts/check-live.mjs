// Fails while a store doesn't serve a version yet, because Chrome takes no new version during a review and people in
// every browser should get the same one.
//
//   node scripts/check-live.mjs <version>
//
// PUBLISH_TO_FIREFOX=true also checks addons.mozilla.org, and PUBLISH_TO_SAFARI=true the App Store for Safari.
// NEVER_LIVE_VERSION names a version that one store never gets, such as `firefox:0.7.0`, so the next release doesn't
// wait for it there. Separate several with spaces.
//
// It asks the public addresses that browsers use, so it needs no credentials.

import { FIREFOX_ADDON_ID } from './manifest.mjs'

const CHROME_EXTENSION_ID = 'khajokjedaapggnioajbdaoaaedaaoeg'

const CHROME_UPDATE_URL =
    'https://clients2.google.com/service/update2/crx?response=updatecheck&acceptformat=crx3&prodversion=9999.0.0.0' +
    `&x=${encodeURIComponent(`id=${CHROME_EXTENSION_ID}&uc`)}`
const MAC_APP_URL = 'https://itunes.apple.com/lookup?bundleId=com.posthog.extension&entity=macSoftware'
const FIREFOX_ADDON_URL = `https://addons.mozilla.org/api/v5/addons/addon/${FIREFOX_ADDON_ID}/`

async function fetchChromeVersion() {
    const response = await fetch(CHROME_UPDATE_URL)
    if (!response.ok) {
        throw new Error(`The Chrome Web Store answered with ${response.status}`)
    }

    return (await response.text()).match(/<updatecheck [^>]*\bversion="([^"]+)"/)?.[1] ?? null
}

async function fetchFirefoxVersion() {
    const response = await fetch(FIREFOX_ADDON_URL)
    // Mozilla hides an add-on until it approves the first version.
    if (response.status === 401 || response.status === 404) {
        return null
    }

    if (!response.ok) {
        throw new Error(`addons.mozilla.org answered with ${response.status}`)
    }

    return (await response.json()).current_version?.version ?? null
}

async function fetchSafariVersion() {
    // Apple's servers keep each answer for a day, and the unused parameter asks for a new one.
    const response = await fetch(`${MAC_APP_URL}&time=${Date.now()}`)
    if (!response.ok) {
        throw new Error(`The App Store for Safari answered with ${response.status}`)
    }

    // The list stays empty until Apple approves the first version.
    return (await response.json()).results[0]?.version ?? null
}

const version = process.argv[2]
if (!version) {
    throw new Error('Usage: node scripts/check-live.mjs <version>')
}

const stores = [{ id: 'chrome', name: 'the Chrome Web Store', fetchVersion: fetchChromeVersion }]
if (process.env.PUBLISH_TO_FIREFOX === 'true') {
    stores.push({ id: 'firefox', name: 'addons.mozilla.org', fetchVersion: fetchFirefoxVersion })
}

if (process.env.PUBLISH_TO_SAFARI === 'true') {
    stores.push({ id: 'safari', name: 'the App Store for Safari', fetchVersion: fetchSafariVersion })
}

const neverLive = (process.env.NEVER_LIVE_VERSION ?? '').split(/\s+/)
const behind = []
for (const { id, name, fetchVersion } of stores) {
    if (neverLive.includes(`${id}:${version}`)) {
        console.log(`Version ${version} will never be live in ${name}, so the next release doesn't wait for it there`)
        continue
    }

    const live = await fetchVersion()
    if (live === version) {
        console.log(`${name} has version ${version}`)
    } else {
        behind.push({ id, found: `${name} has ${live ?? 'no version'}` })
    }
}

if (behind.length > 0) {
    console.error(
        `::error::Version ${version} is not live everywhere: ${behind.map(({ found }) => found).join(', ')}. ` +
            `Re-run this job when it is. If a store rejected ${version} or never got it, set the repository variable ` +
            `NEVER_LIVE_VERSION first: ${behind.map(({ id }) => `${id}:${version}`).join(' ')}`
    )
    process.exit(1)
}
