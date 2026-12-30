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

    interface Existing {
        uploads?: [buildNumber: string, state: string][]
        hasBuild?: boolean
        versions?: Record<string, string>
        hasDraft?: boolean
    }

    /** Runs the script with an App Store Connect that has these things, and an Xcode that only records its call. */
    function publish(
        { uploads = [], hasBuild = false, versions = {}, hasDraft = false }: Existing,
        { ownUploadState = 'COMPLETE', version = VERSION } = {}
    ): { status: number | null; exported: boolean; keyFileLeft: boolean; writes: string[] } {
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
            const before = ${JSON.stringify(uploads.map(toUpload))}
            const own = ${JSON.stringify(toUpload([BUILD_NUMBER, ownUploadState]))}
            const versions = ${JSON.stringify(
                Object.entries(versions).map(([versionString, appVersionState]) => ({
                    id: `version-${versionString}`,
                    attributes: { versionString, appVersionState },
                }))
            )}
            globalThis.fetch = async (url, { method, body }) => {
                const { pathname, searchParams } = new URL(url)
                const exported = fs.existsSync('${folder}/key-path')
                if (method !== 'GET') {
                    fs.appendFileSync('${folder}/writes', method + ' ' + pathname.slice(4) + ' ' + body + '\\n')
                    return pathname.endsWith('/relationships/build')
                        ? new Response(null, { status: 204 })
                        : reply({ id: 'new', attributes: {} })
                }
                if (pathname.endsWith('/buildUploads')) {
                    return reply(exported ? [...before, own] : before)
                }
                if (pathname.endsWith('/appStoreVersions')) {
                    const name = searchParams.get('filter[versionString]')
                    const states = searchParams.get('filter[appVersionState]')?.split(',')
                    return reply(versions.filter(({ attributes }) => name
                        ? attributes.versionString === name
                        : states.includes(attributes.appVersionState)))
                }
                return reply({
                    '/v1/apps': [{ id: 'app', attributes: { bundleId: 'com.posthog.extension' } }],
                    '/v1/builds': ${hasBuild} || (exported && ${ownUploadState === 'COMPLETE'}) ? [{ id: 'build' }] : [],
                    '/v1/reviewSubmissions': ${hasDraft} ? [{ id: 'draft' }] : [],
                }[pathname] ?? [{ id: 'en-US' }])
            }`
        const { status } = spawnSync(
            process.execPath,
            [
                '--import',
                `data:text/javascript,${encodeURIComponent(fetchStub)}`,
                'scripts/publish-safari.mjs',
                version,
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
        const writesFile = path.join(folder, 'writes')
        const exported = existsSync(keyPathFile)
        return {
            status,
            exported,
            keyFileLeft: exported && existsSync(readFileSync(keyPathFile, 'utf8').trim()),
            writes: existsSync(writesFile) ? readFileSync(writesFile, 'utf8').trim().split('\n') : [],
        }
    }

    /** The method and the path of each request that changes something. */
    const toRequests = (writes: string[]): string[] => writes.map((write) => write.split(' ').slice(0, 2).join(' '))

    const SUBMIT_NEW_VERSION = [
        'POST appStoreVersions',
        'POST reviewSubmissions',
        'PATCH appStoreVersions/new/relationships/build',
        'PATCH appStoreVersionLocalizations/en-US',
        'POST reviewSubmissionItems',
        'PATCH reviewSubmissions/new',
    ]

    test.each([
        ['uploads and submits a new version', {}, true, SUBMIT_NEW_VERSION],
        ['uploads again after Apple refused a build', { uploads: [['14.1', 'FAILED']] }, true, SUBMIT_NEW_VERSION],
        ['submits a build that is already there', { hasBuild: true }, false, SUBMIT_NEW_VERSION],
        [
            'continues with a version that was not submitted',
            { hasBuild: true, versions: { [VERSION]: 'READY_FOR_REVIEW' }, hasDraft: true },
            false,
            ['PATCH reviewSubmissions/draft'],
        ],
        [
            'leaves a version alone that is in review',
            { hasBuild: true, versions: { [VERSION]: 'WAITING_FOR_REVIEW' } },
            false,
            [],
        ],
        [
            'renames the unreleased version',
            { versions: { '0.0.1': 'REJECTED' } },
            true,
            [
                'PATCH appStoreVersions/version-0.0.1',
                'POST reviewSubmissions',
                'PATCH appStoreVersions/new/relationships/build',
                ...SUBMIT_NEW_VERSION.slice(3),
            ],
        ],
    ] satisfies [string, Existing, boolean, string[]][])('%s', (_, existing, exported, requests) => {
        const { writes, ...result } = publish(existing)

        expect(result).toEqual({ status: 0, exported, keyFileLeft: false })
        expect(toRequests(writes)).toEqual(requests)
    })

    test('submits nothing when Apple refuses the build', () => {
        expect(publish({}, { ownUploadState: 'FAILED' })).toEqual({
            status: 1,
            exported: true,
            keyFileLeft: false,
            writes: [],
        })
    })

    test('takes the release notes from the changelog, without other browsers', () => {
        const { writes } = publish({ hasBuild: true }, { version: '0.7.0' })
        const notes = writes.find((write) => write.startsWith('PATCH appStoreVersionLocalizations'))

        expect(notes).toContain('- You now connect to PostHog first')
        expect(notes).not.toMatch(/Firefox|Chrome|github\.com|\*\*/)
    })
})
