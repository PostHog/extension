// Signs the Mac app with the Safari extension and uploads it to App Store Connect. A person submits it for review there.
//
//   node scripts/publish-safari.mjs <version> <build number> <xcarchive>
//
// `package-safari.mjs` makes the archive. APP_STORE_CONNECT_ISSUER_ID, APP_STORE_CONNECT_KEY_ID and
// APP_STORE_CONNECT_PRIVATE_KEY hold the API key. The release workflow runs this without installing dependencies, so it
// uses only what Node and Xcode have. A retry skips a version that App Store Connect already has.

import { execFileSync } from 'node:child_process'
import { sign } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const API_URL = 'https://api.appstoreconnect.apple.com'
const APP_ID = 'com.posthog.extension'
const APPLE_TEAM_ID = '2ZQLYN8HTB'
const TOKEN_LIFETIME_SECONDS = 300
const PROCESSING_POLL_MS = 20_000
const PROCESSING_POLLS = 45

// Apple makes the certificates and keeps their private keys, so nobody has to store or renew one.
const EXPORT_OPTIONS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key><string>app-store-connect</string>
    <key>destination</key><string>upload</string>
    <key>signingStyle</key><string>automatic</string>
    <key>teamID</key><string>${APPLE_TEAM_ID}</string>
    <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
`

const [version, buildNumber, archive] = process.argv.slice(2)
if (!version || !buildNumber || !archive) {
    throw new Error('Usage: node scripts/publish-safari.mjs <version> <build number> <xcarchive>')
}

const {
    APP_STORE_CONNECT_ISSUER_ID: issuerId,
    APP_STORE_CONNECT_KEY_ID: keyId,
    APP_STORE_CONNECT_PRIVATE_KEY: privateKey,
    ...envWithoutKey
} = process.env
if (!issuerId || !keyId || !privateKey) {
    throw new Error('Set APP_STORE_CONNECT_ISSUER_ID, APP_STORE_CONNECT_KEY_ID and APP_STORE_CONNECT_PRIVATE_KEY')
}

function createToken() {
    /** @param {object} value */
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const issuedAt = Math.floor(Date.now() / 1000)
    const payload = {
        iss: issuerId,
        iat: issuedAt,
        exp: issuedAt + TOKEN_LIFETIME_SECONDS,
        aud: 'appstoreconnect-v1',
    }
    const content = `${encode({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${encode(payload)}`
    // Tokens take the two halves of the signature one after the other, not Node's default encoding.
    const signature = sign('sha256', Buffer.from(content), { key: String(privateKey), dsaEncoding: 'ieee-p1363' })
    return `${content}.${signature.toString('base64url')}`
}

/**
 * @param {string} apiPath
 * @param {Record<string, string>} filters
 * @returns {Promise<any[]>}
 */
async function list(apiPath, filters) {
    const query = new URLSearchParams(Object.entries(filters).map(([name, value]) => [`filter[${name}]`, value]))
    const response = await fetch(`${API_URL}/v1/${apiPath}?${query}`, {
        headers: { Authorization: `Bearer ${createToken()}` },
    })
    if (!response.ok) {
        throw new Error(`App Store Connect answered ${apiPath} with ${response.status}: ${await response.text()}`)
    }

    return (await response.json()).data
}

async function findAppId() {
    const apps = await list('apps', { bundleId: APP_ID })
    const app = apps.find(({ attributes }) => attributes.bundleId === APP_ID)
    if (!app) {
        throw new Error(
            `App Store Connect has no app ${APP_ID} that this key can see. See "Set up releases" in README.md.`
        )
    }

    return app.id
}

/** @param {string} appId */
const listUploads = async (appId) =>
    await list(`apps/${appId}/buildUploads`, { cfBundleShortVersionString: version, platform: 'MAC_OS' })

/**
 * Apple lists an upload at once and its build only later, but doesn't say that a build from Xcode always has an upload.
 *
 * @param {string} appId
 */
async function hasVersion(appId) {
    const uploads = await listUploads(appId)
    if (uploads.some(({ attributes }) => ['PROCESSING', 'COMPLETE'].includes(attributes.state?.state))) {
        return true
    }

    const builds = await list('builds', {
        app: appId,
        'preReleaseVersion.version': version,
        'preReleaseVersion.platform': 'MAC_OS',
        processingState: 'PROCESSING,VALID',
    })
    return builds.length > 0
}

function signAndUpload() {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'app-store-connect-'))
    try {
        const keyFile = path.join(folder, 'key.p8')
        const optionsFile = path.join(folder, 'export-options.plist')
        fs.writeFileSync(keyFile, String(privateKey), { mode: 0o600 })
        fs.writeFileSync(optionsFile, EXPORT_OPTIONS)

        execFileSync(
            'xcodebuild',
            [
                '-exportArchive',
                '-archivePath',
                archive,
                '-exportPath',
                path.join(folder, 'export'),
                '-exportOptionsPlist',
                optionsFile,
                '-allowProvisioningUpdates',
                '-authenticationKeyPath',
                keyFile,
                '-authenticationKeyID',
                String(keyId),
                '-authenticationKeyIssuerID',
                String(issuerId),
            ],
            { stdio: 'inherit', env: envWithoutKey }
        )
    } finally {
        fs.rmSync(folder, { recursive: true, force: true })
    }
}

/**
 * Apple checks a build after the upload, and otherwise reports a refusal only by email.
 *
 * @param {string} appId
 */
async function waitForProcessing(appId) {
    for (let poll = 0; poll < PROCESSING_POLLS; poll++) {
        const uploads = await listUploads(appId)
        const state = uploads.find(({ attributes }) => attributes.cfBundleVersion === buildNumber)?.attributes.state
        if (state?.state === 'COMPLETE') {
            return
        }

        if (state?.state === 'FAILED') {
            throw new Error(`Apple refused Safari build ${buildNumber}: ${JSON.stringify(state.errors, null, 2)}`)
        }

        await sleep(PROCESSING_POLL_MS)
    }

    console.log(
        `::warning::Apple still processes Safari build ${buildNumber}. Check in App Store Connect that it accepts it.`
    )
}

const appId = await findAppId()
if (await hasVersion(appId)) {
    console.log(`App Store Connect already has Safari version ${version}`)
} else {
    signAndUpload()
    await waitForProcessing(appId)
    console.log(`Uploaded Safari version ${version}, build ${buildNumber}. Submit it for review in App Store Connect.`)
}
