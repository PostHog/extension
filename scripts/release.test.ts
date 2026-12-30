import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const VERSION = '0.7.0'

describe('check-live.mjs', () => {
    /** Runs the script with stores that answer with these versions. */
    function checkLive(live: { chrome: string; firefox: string | null }, neverLive?: string): number | null {
        const fetchStub = `globalThis.fetch = async (url) => url.includes('addons.mozilla.org')
            ? new Response('{"current_version":{"version":"${live.firefox}"}}', { status: ${live.firefox ? 200 : 404} })
            : new Response('<updatecheck status="ok" version="${live.chrome}"/>')`
        const { status } = spawnSync(
            process.execPath,
            ['--import', `data:text/javascript,${encodeURIComponent(fetchStub)}`, 'scripts/check-live.mjs', VERSION],
            { env: { ...process.env, PUBLISH_TO_FIREFOX: 'true', NEVER_LIVE_VERSION: neverLive } }
        )
        return status
    }

    test.each([
        ['passes when every store has the version', { chrome: VERSION, firefox: VERSION }, undefined, 0],
        ['waits for a store in review', { chrome: VERSION, firefox: '0.6.1' }, undefined, 1],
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
