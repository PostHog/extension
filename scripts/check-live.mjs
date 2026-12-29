// Fails while a store doesn't serve a version yet, because Chrome takes no new version during a review and people in
// both browsers should get the same one.
//
//   node scripts/check-live.mjs <version>
//
// PUBLISH_TO_FIREFOX=true also checks addons.mozilla.org.
// NEVER_LIVE_VERSION names a version that a store rejected, so a release that fixes it can go out.
//
// It asks the public addresses that browsers use, so it needs no credentials.

const CHROME_EXTENSION_ID = 'khajokjedaapggnioajbdaoaaedaaoeg'
const FIREFOX_ADDON_ID = 'extension@posthog.com'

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
if (process.env.NEVER_LIVE_VERSION === version) {
    console.log(`Version ${version} will never be live, so the next release doesn't wait for it`)
    process.exit(0)
}

const liveVersions = { 'the Chrome Web Store': await fetchChromeVersion() }
if (process.env.PUBLISH_TO_FIREFOX === 'true') {
    liveVersions['addons.mozilla.org'] = await fetchFirefoxVersion()
}
const behind = Object.entries(liveVersions).filter(([, live]) => live !== version)
if (behind.length > 0) {
    const found = behind.map(([store, live]) => `${store} has ${live ?? 'no version'}`).join(', ')
    console.error(
        `::error::Version ${version} is not live everywhere: ${found}. Re-run this job when it is. ` +
            `If a store rejected ${version}, set the repository variable NEVER_LIVE_VERSION to ${version} first.`
    )
    process.exit(1)
}
console.log(`Every store has version ${version}`)
