// Signs the Mac app with the Safari extension, uploads it to App Store Connect and submits it for review. Apple releases
// it after the approval.
//
//   node scripts/publish-safari.mjs <version> <build number> <xcarchive>
//
// `package-safari.mjs` makes the archive. APP_STORE_CONNECT_ISSUER_ID, APP_STORE_CONNECT_KEY_ID and
// APP_STORE_CONNECT_PRIVATE_KEY hold the API key. The release workflow runs this without installing dependencies, so it
// uses only what Node and Xcode have. A retry continues where the failed run stopped.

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
const PLATFORM = 'MAC_OS'
const UNRELEASED_STATES = [
    'PREPARE_FOR_SUBMISSION',
    'READY_FOR_REVIEW',
    'DEVELOPER_REJECTED',
    'REJECTED',
    'METADATA_REJECTED',
    'INVALID_BINARY',
]
const CHANGELOG = path.join(import.meta.dirname, '../CHANGELOG.md')
const RELEASE_NOTES_LIMIT = 4000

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
 * @param {'GET' | 'POST' | 'PATCH'} method
 * @param {string} apiPath
 * @param {object} [data]
 * @returns {Promise<any>}
 */
async function call(method, apiPath, data) {
    const response = await fetch(`${API_URL}/v1/${apiPath}`, {
        method,
        headers: { Authorization: `Bearer ${createToken()}`, 'Content-Type': 'application/json' },
        body: data && JSON.stringify({ data }),
    })
    const text = await response.text()
    if (!response.ok) {
        throw new Error(`App Store Connect answered ${method} ${apiPath} with ${response.status}: ${text}`)
    }

    return text ? JSON.parse(text).data : null
}

/**
 * @param {string} apiPath
 * @param {Record<string, string>} [filters]
 * @returns {Promise<any[]>}
 */
async function list(apiPath, filters = {}) {
    const query = new URLSearchParams(Object.entries(filters).map(([name, value]) => [`filter[${name}]`, value]))
    return await call('GET', `${apiPath}?${query}`)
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
    await list(`apps/${appId}/buildUploads`, { cfBundleShortVersionString: version, platform: PLATFORM })

/**
 * @param {string} appId
 * @param {string} states
 */
const listBuilds = async (appId, states) =>
    await list('builds', {
        app: appId,
        'preReleaseVersion.version': version,
        'preReleaseVersion.platform': PLATFORM,
        processingState: states,
    })

/**
 * Apple lists an upload at once and its build only later, but doesn't say that a build from Xcode always has an upload.
 *
 * @param {string} appId
 */
async function hasVersion(appId) {
    const uploads = await listUploads(appId)
    return (
        uploads.some(({ attributes }) => ['PROCESSING', 'COMPLETE'].includes(attributes.state?.state)) ||
        (await listBuilds(appId, 'PROCESSING,VALID')).length > 0
    )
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
 * @returns {Promise<string>} The ID of the build
 */
async function waitForBuild(appId) {
    for (let poll = 0; poll < PROCESSING_POLLS; poll++) {
        const [build] = await listBuilds(appId, 'VALID')
        if (build) {
            return build.id
        }

        const uploads = await listUploads(appId)
        const state = uploads.find(({ attributes }) => attributes.cfBundleVersion === buildNumber)?.attributes.state
        if (state?.state === 'FAILED') {
            throw new Error(`Apple refused Safari build ${buildNumber}: ${JSON.stringify(state.errors, null, 2)}`)
        }

        await sleep(PROCESSING_POLL_MS)
    }

    throw new Error(
        `Apple still processes Safari version ${version}. Re-run this job when App Store Connect lists the build.`
    )
}

/** The changes for people who use Safari, as plain text. Apple can reject an app whose texts name other platforms. */
function readReleaseNotes() {
    const [, afterHeading = ''] = fs.readFileSync(CHANGELOG, 'utf8').split(`\n## ${version}\n`)
    const [entry] = afterHeading.split('\n## ')
    const changes = entry
        .split('\n')
        .filter((line) => line.startsWith('- ') && !/chrome|firefox|mozilla/i.test(line))
        .map((line) => line.replace(/^- \[[0-9a-f]+\]\(\S+\) /, '- ').replaceAll(/\*\*|`/g, ''))
    return changes.join('\n').slice(0, RELEASE_NOTES_LIMIT) || 'Fixes and improvements.'
}

/**
 * Apple allows one unreleased version at a time, so this renames one that never got released.
 *
 * @param {string} appId
 */
async function createVersion(appId) {
    const attributes = { versionString: version, releaseType: 'AFTER_APPROVAL' }
    const [unreleased] = await list(`apps/${appId}/appStoreVersions`, {
        platform: PLATFORM,
        appVersionState: UNRELEASED_STATES.join(','),
    })
    if (unreleased) {
        return await call('PATCH', `appStoreVersions/${unreleased.id}`, {
            type: 'appStoreVersions',
            id: unreleased.id,
            attributes,
        })
    }

    return await call('POST', 'appStoreVersions', {
        type: 'appStoreVersions',
        attributes: { ...attributes, platform: PLATFORM, copyright: `${new Date().getFullYear()} PostHog Inc.` },
        relationships: { app: { data: { type: 'apps', id: appId } } },
    })
}

/**
 * @param {string} versionId
 * @param {string} buildId
 */
async function fillInVersion(versionId, buildId) {
    await call('PATCH', `appStoreVersions/${versionId}/relationships/build`, { type: 'builds', id: buildId })

    const whatsNew = readReleaseNotes()
    for (const { id } of await list(`appStoreVersions/${versionId}/appStoreVersionLocalizations`)) {
        await call('PATCH', `appStoreVersionLocalizations/${id}`, {
            type: 'appStoreVersionLocalizations',
            id,
            attributes: { whatsNew },
        })
    }
}

/**
 * @param {string} appId
 * @param {string} buildId
 */
async function submitForReview(appId, buildId) {
    const [existing] = await list(`apps/${appId}/appStoreVersions`, { platform: PLATFORM, versionString: version })
    const state = existing?.attributes.appVersionState
    if (existing && state !== 'PREPARE_FOR_SUBMISSION' && state !== 'READY_FOR_REVIEW') {
        console.log(`Safari version ${version} was already submitted. Its state is ${state}.`)
        return
    }

    const { id: versionId } = existing ?? (await createVersion(appId))
    const [draft] = await list('reviewSubmissions', { app: appId, platform: PLATFORM, state: 'READY_FOR_REVIEW' })
    const submission =
        draft ??
        (await call('POST', 'reviewSubmissions', {
            type: 'reviewSubmissions',
            attributes: { platform: PLATFORM },
            relationships: { app: { data: { type: 'apps', id: appId } } },
        }))

    // In the other state, an earlier run already filled in the version and added it to the draft.
    if (state !== 'READY_FOR_REVIEW') {
        await fillInVersion(versionId, buildId)
        await call('POST', 'reviewSubmissionItems', {
            type: 'reviewSubmissionItems',
            relationships: {
                reviewSubmission: { data: { type: 'reviewSubmissions', id: submission.id } },
                appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } },
            },
        })
    }

    await call('PATCH', `reviewSubmissions/${submission.id}`, {
        type: 'reviewSubmissions',
        id: submission.id,
        attributes: { submitted: true },
    })
    console.log(`Submitted Safari version ${version} for review. It goes live when Apple approves it.`)
}

const appId = await findAppId()
if (await hasVersion(appId)) {
    console.log(`App Store Connect already has a build of Safari version ${version}`)
} else {
    signAndUpload()
}

await submitForReview(appId, await waitForBuild(appId))
