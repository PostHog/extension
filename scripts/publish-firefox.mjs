// Submits a version to addons.mozilla.org (AMO), which reviews it and then publishes it.
//
//   node scripts/publish-firefox.mjs <version> <extension zip> <source zip>
//
// AMO_JWT_ISSUER and AMO_JWT_SECRET hold the API credentials. The release workflow runs this without installing
// dependencies, so it uses only what Node has. A retry continues where the failed run stopped.

import { createHmac, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const AMO_URL = process.env.AMO_URL ?? 'https://addons.mozilla.org'
const ADDON_ID = 'extension@posthog.com'
const TOKEN_LIFETIME_SECONDS = 60
const VALIDATION_POLL_MS = Number(process.env.AMO_POLL_MS ?? 10_000)
const VALIDATION_POLLS = 60
const NOTES_FOR_REVIEWERS =
    'The source archive is the whole public repository, https://github.com/PostHog/extension. ' +
    'The build steps are in README.md, under "Build the Firefox package from source".'

const [version, extensionZip, sourceZip] = process.argv.slice(2)
const { AMO_JWT_ISSUER: issuer, AMO_JWT_SECRET: secret } = process.env
if (!version || !extensionZip || !sourceZip) {
    throw new Error('Usage: node scripts/publish-firefox.mjs <version> <extension zip> <source zip>')
}

if (!issuer || !secret) {
    throw new Error('Set AMO_JWT_ISSUER and AMO_JWT_SECRET')
}

/** AMO takes a short-lived token that the caller signs, a new one for each request. */
function createToken() {
    /** @param {object} value */
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const issuedAt = Math.floor(Date.now() / 1000)
    const payload = { iss: issuer, jti: randomUUID(), iat: issuedAt, exp: issuedAt + TOKEN_LIFETIME_SECONDS }
    const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`
    const signature = createHmac('sha256', String(secret)).update(content).digest('base64url')
    return `${content}.${signature}`
}

/**
 * @param {'GET' | 'POST' | 'PATCH'} method
 * @param {string} apiPath
 * @param {object} [body]
 * @returns {Promise<any>} The answer, or `null` when AMO doesn't have what the path names.
 */
async function callAmo(method, apiPath, body) {
    const isForm = body instanceof FormData
    const response = await fetch(`${AMO_URL}/api/v5/addons/${apiPath}`, {
        method,
        headers: {
            Authorization: `JWT ${createToken()}`,
            ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
        },
        body: isForm || !body ? body : JSON.stringify(body),
    })
    const text = await response.text()
    if (method === 'GET' && response.status === 404) {
        return null
    }

    if (!response.ok) {
        throw new Error(`addons.mozilla.org answered ${method} ${apiPath} with ${response.status}: ${text}`)
    }

    return JSON.parse(text)
}

/**
 * @param {string} field
 * @param {string} filePath
 * @param {Record<string, string>} [otherFields]
 */
function fileForm(field, filePath, otherFields = {}) {
    const form = new FormData()
    for (const [name, value] of Object.entries(otherFields)) {
        form.append(name, value)
    }

    form.append(field, new File([fs.readFileSync(filePath)], path.basename(filePath), { type: 'application/zip' }))
    return form
}

async function uploadAndValidate() {
    let upload = await callAmo('POST', 'upload/', fileForm('upload', extensionZip, { channel: 'listed' }))
    for (let poll = 0; !upload?.processed && poll < VALIDATION_POLLS; poll++) {
        await sleep(VALIDATION_POLL_MS)
        upload = (await callAmo('GET', `upload/${upload.uuid}/`)) ?? upload
    }

    if (!upload.processed) {
        throw new Error('addons.mozilla.org did not finish the validation in time')
    }

    if (!upload.valid) {
        const errors = upload.validation?.messages?.filter(
            (/** @type {{ type: string }} */ { type }) => type === 'error'
        )
        throw new Error(`addons.mozilla.org refused the package: ${JSON.stringify(errors, null, 2)}`)
    }

    return upload.uuid
}

const versionPath = `addon/${ADDON_ID}/versions/v${version}/`

if (!(await callAmo('GET', `addon/${ADDON_ID}/`))) {
    throw new Error(`addons.mozilla.org has no add-on ${ADDON_ID}. Submit the first version by hand, see README.md.`)
}

let submitted = await callAmo('GET', versionPath)
if (submitted) {
    console.log(`addons.mozilla.org already has version ${version}`)
} else {
    const upload = await uploadAndValidate()
    submitted = await callAmo('POST', `addon/${ADDON_ID}/versions/`, { upload, approval_notes: NOTES_FOR_REVIEWERS })
}

// Reviewers reject a bundled add-on that comes without its source.
if (!submitted.source) {
    await callAmo('PATCH', versionPath, fileForm('source', sourceZip))
}

console.log(`Submitted version ${version} to addons.mozilla.org for review`)
