// Checks the packages that `pnpm build` wrote, because a store refuses some problems only after the upload:
//
//   - Mozilla's own linter, which addons.mozilla.org also runs, has no error and no new kind of warning.
//   - No script grows past its budget.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = path.resolve(import.meta.dirname, '..')

// Files that match may give the warning. A new kind of warning, such as `eval` in another file, needs a look first.
/** @type {Record<string, RegExp>} */
const KNOWN_WARNINGS = {
    // React and DOMPurify set `innerHTML`.
    UNSAFE_VAR_ASSIGNMENT: /^(content|panel)\.js$/,
    // lodash in the JSON viewer finds the global object with `Function('return this')`. The extension pages' content
    // security policy blocks it, but lodash reaches it only when `globalThis` and `self` are missing.
    DANGEROUS_EVAL: /^chunks\/react-json-view-/,
    // The data collection keys need a newer Firefox for Android, which the extension doesn't support.
    KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION: /^manifest\.json$/,
}

// The browser parses these again on every page or wake-up. The small ones must stay free of React, kea and posthog-js.
/** @type {Record<string, number>} */
const MAX_BYTES = {
    'content.js': 1_900_000,
    'background.js': 25_000,
    'page-agent.js': 10_000,
}

/** @typedef {{ code: string, message: string, file?: string, line?: number }} LinterMessage */

/** @returns {Promise<{ errors: LinterMessage[], warnings: LinterMessage[] }>} */
async function lintFirefoxPackage() {
    const linter = path.join(root, 'node_modules/.bin/addons-linter')
    const args = [path.join(root, 'dist/firefox'), '--output', 'json']

    // The linter exits with 1 when it finds an error, and still prints its report.
    const { stdout } = await run(linter, args, { maxBuffer: 50_000_000 }).catch((error) => {
        if (error.stdout) {
            return error
        }

        throw error
    })

    return JSON.parse(stdout)
}

/** @param {LinterMessage} message */
function describe({ code, message, file, line }) {
    return `${file ?? 'package'}${line ? `:${line}` : ''}: ${message} (${code})`
}

const { errors, warnings } = await lintFirefoxPackage()
const newWarnings = warnings.filter(({ code, file }) => !KNOWN_WARNINGS[code]?.test(file ?? ''))
const problems = [...errors, ...newWarnings].map(describe)

for (const [file, maxBytes] of Object.entries(MAX_BYTES)) {
    const { size } = fs.statSync(path.join(root, 'dist/chrome', file))
    console.log(`${file}: ${size} of ${maxBytes} bytes`)

    if (size > maxBytes) {
        problems.push(`${file} has ${size} bytes, over its budget of ${maxBytes}`)
    }
}

if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
}

console.log('The packages pass')
