import { spawnSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const VERSION = '0.7.0'

describe('check-live.mjs', () => {
    /** Runs the script with stores that answer with these versions. */
    function checkLive(
        live: { chrome: string; firefox: string | null; safari?: string | null },
        neverLive?: string
    ): number | null {
        const apps = live.safari ? [{ version: live.safari }] : []
        const fetchStub = `globalThis.fetch = async (url) => {
            if (url.includes('addons.mozilla.org')) {
                return new Response('{"current_version":{"version":"${live.firefox}"}}', { status: ${live.firefox ? 200 : 404} })
            }
            if (url.includes('itunes.apple.com')) {
                return new Response('${JSON.stringify({ results: apps })}')
            }
            return new Response('<updatecheck status="ok" version="${live.chrome}"/>')
        }`
        const { status } = spawnSync(
            process.execPath,
            ['--import', `data:text/javascript,${encodeURIComponent(fetchStub)}`, 'scripts/check-live.mjs', VERSION],
            {
                env: {
                    ...process.env,
                    PUBLISH_TO_FIREFOX: 'true',
                    PUBLISH_TO_SAFARI: String(live.safari !== undefined),
                    NEVER_LIVE_VERSION: neverLive,
                },
            }
        )
        return status
    }

    test.each([
        ['passes when every store has the version', { chrome: VERSION, firefox: VERSION }, undefined, 0],
        ['waits for a store in review', { chrome: VERSION, firefox: '0.6.1' }, undefined, 1],
        ['passes when Safari has it too', { chrome: VERSION, firefox: VERSION, safari: VERSION }, undefined, 0],
        ['waits for Safari', { chrome: VERSION, firefox: VERSION, safari: '0.6.1' }, undefined, 1],
        ['waits for the first version in Safari', { chrome: VERSION, firefox: VERSION, safari: null }, undefined, 1],
        ['skips Safari', { chrome: VERSION, firefox: VERSION, safari: null }, 'safari:0.7.0', 0],
        ['skips the store that never gets the version', { chrome: VERSION, firefox: null }, 'firefox:0.7.0', 0],
        ['still waits for the other store', { chrome: '0.6.1', firefox: null }, 'firefox:0.7.0', 1],
        ['skips several stores', { chrome: '0.6.1', firefox: null }, 'chrome:0.7.0 firefox:0.7.0', 0],
        ['ignores an older version', { chrome: VERSION, firefox: null }, 'firefox:0.6.0', 1],
    ])('%s', (_, live, neverLive, expected) => {
        expect(checkLive(live, neverLive)).toBe(expected)
    })
})

describe('the step that submits to the Chrome Web Store', () => {
    /** Runs the step from the workflow with a `curl` that answers like a store whose draft has `draftVersion`. */
    function submit(draftVersion: string): { status: number | null; calls: string } {
        const folder = mkdtempSync(path.join(tmpdir(), 'release-test-'))
        const workflow = readFileSync('.github/workflows/release.yml', 'utf8')
        const step = workflow
            .split('- name: Submit to the Chrome Web Store')[1]
            .split('run: |\n')[1]
            .split('\n\n            - ')[0]
        const uploadError = JSON.stringify({
            error: {
                message:
                    `Invalid version number in manifest: ${VERSION}. Please make sure the newly uploaded package has a ` +
                    `larger version in file manifest.json than the published package: ${draftVersion}.`,
            },
        })
        writeFileSync(
            path.join(folder, 'curl'),
            `#!/bin/bash
echo "$*" >> ${folder}/calls
while [ "$1" != '-o' ]; do shift; done
case "$*" in
    *:upload) echo '${uploadError}' > "$2"; exit 22 ;;
    *) echo '{}' > "$2" ;;
esac`
        )
        chmodSync(path.join(folder, 'curl'), 0o755)

        const { status } = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step], {
            env: {
                ...process.env,
                PATH: `${folder}:${process.env.PATH}`,
                RUNNER_TEMP: folder,
                GITHUB_STEP_SUMMARY: path.join(folder, 'summary'),
                CWS_ITEM: 'item',
                NEW_VERSION: VERSION,
            },
        })
        return { status, calls: readFileSync(path.join(folder, 'calls'), 'utf8') }
    }

    test('submits the version that an earlier run uploaded', () => {
        const { status, calls } = submit(VERSION)

        expect(status).toBe(0)
        expect(calls).toContain('item:publish')
    })

    test('stops when the store has another version', () => {
        const { status, calls } = submit('0.8.0')

        expect(status).toBe(1)
        expect(calls).not.toContain('item:publish')
    })
})

describe('publish-safari.mjs', () => {
    const BUILD_NUMBER = '14.2'

    /** Runs the script with an App Store Connect that has these uploads, and an Xcode that only records its call. */
    function publish(
        existing: { uploads?: [version: string, state: string][]; builds?: number },
        ownUploadState = 'COMPLETE'
    ): { status: number | null; exported: boolean; keyFileLeft: boolean } {
        const folder = mkdtempSync(path.join(tmpdir(), 'release-test-'))
        const toUpload = ([cfBundleVersion, state]: [string, string]): object => ({
            attributes: { cfBundleVersion, state: { state, errors: [] } },
        })
        const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
        writeFileSync(
            path.join(folder, 'xcodebuild'),
            `#!/bin/bash
while [ "$1" != '-authenticationKeyPath' ]; do shift; done
[ -s "$2" ] && echo "$2" > ${folder}/key-path`
        )
        chmodSync(path.join(folder, 'xcodebuild'), 0o755)

        const fetchStub = `
            import fs from 'node:fs'
            const reply = (data) => new Response(JSON.stringify({ data }))
            const before = ${JSON.stringify((existing.uploads ?? []).map(toUpload))}
            const own = ${JSON.stringify(toUpload([BUILD_NUMBER, ownUploadState]))}
            globalThis.fetch = async (url) => {
                const { pathname } = new URL(url)
                if (pathname.endsWith('/buildUploads')) {
                    return reply(fs.existsSync('${folder}/key-path') ? [...before, own] : before)
                }
                return reply(pathname === '/v1/apps'
                    ? [{ id: '1', attributes: { bundleId: 'com.posthog.extension' } }]
                    : Array(${existing.builds ?? 0}).fill({}))
            }`
        const { status } = spawnSync(
            process.execPath,
            [
                '--import',
                `data:text/javascript,${encodeURIComponent(fetchStub)}`,
                'scripts/publish-safari.mjs',
                VERSION,
                BUILD_NUMBER,
                'PostHog.xcarchive',
            ],
            {
                env: {
                    ...process.env,
                    PATH: `${folder}:${process.env.PATH}`,
                    APP_STORE_CONNECT_ISSUER_ID: 'issuer',
                    APP_STORE_CONNECT_KEY_ID: 'key',
                    APP_STORE_CONNECT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
                },
            }
        )
        const keyPathFile = path.join(folder, 'key-path')
        const exported = existsSync(keyPathFile)
        return { status, exported, keyFileLeft: exported && existsSync(readFileSync(keyPathFile, 'utf8').trim()) }
    }

    test.each([
        ['uploads a new version', {}, true],
        ['uploads again after Apple refused a build', { uploads: [['14.1', 'FAILED']] }, true],
        ['skips a version that Apple is processing', { uploads: [['14.1', 'PROCESSING']] }, false],
        ['skips a version that a person uploaded', { builds: 1 }, false],
    ] satisfies [string, Parameters<typeof publish>[0], boolean][])('%s', (_, existing, exported) => {
        expect(publish(existing)).toEqual({ status: 0, exported, keyFileLeft: false })
    })

    test('fails when Apple refuses the build', () => {
        expect(publish({}, 'FAILED')).toEqual({ status: 1, exported: true, keyFileLeft: false })
    })
})
