// Fails while a store doesn't serve a version yet, because Chrome takes no new version during a review and people in
// both browsers should get the same one.
//
//   node scripts/check-live.mjs <version>
//
// PUBLISH_TO_FIREFOX=true also checks addons.mozilla.org.
// NEVER_LIVE_VERSION names a version that one store never gets, such as `firefox:0.7.0`, so the next release doesn't
// wait for it there. Separate several with spaces.
//
// It asks the public addresses that browsers use, so it needs no credentials.

import { FIREFOX_ADDON_ID } from './manifest.mjs'

const CHROME_EXTENSION_ID = 'khajokjedaapggnioajbdaoaaedaaoeg'

const CHROME_UPDATE_URL =
    'https://clients2.google.com/service/update2/crx?response=updatecheck&acceptformat=crx3&prodversion=9999.0.0.0' +
    `&x=${encodeURIComponent(`id=${CHROME_EXTENSION_ID}&uc`)}`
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

const version = process.argv[2]
if (!version) {
    throw new Error('Usage: node scripts/check-live.mjs <version>')
}

const stores = [{ id: 'chrome', name: 'the Chrome Web Store', fetchVersion: fetchChromeVersion }]
if (process.env.PUBLISH_TO_FIREFOX === 'true') {
    stores.push({ id: 'firefox', name: 'addons.mozilla.org', fetchVersion: fetchFirefoxVersion })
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
