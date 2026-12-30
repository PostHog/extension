import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import readline from 'node:readline'

// The first macOS whose WebKit runs web extensions outside Safari.
const OLDEST_MACOS = '15.4'

/** Builds `host.swift` and starts it. Every command it knows is a method call: `run('open', { url })`. */
export function startSafariHost(outDir) {
    const executable = path.join(outDir, 'safari-host')
    // Without a target, the compiler builds for the first release of the system's major version, which can be too old.
    const target = `${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos${OLDEST_MACOS}`
    execFileSync(
        'xcrun',
        ['swiftc', '-target', target, path.join(import.meta.dirname, 'host.swift'), '-o', executable],
        { stdio: 'inherit' }
    )

    const host = spawn(executable, { stdio: ['pipe', 'pipe', 'inherit'] })
    const waiting = new Map()
    let nextId = 1

    readline.createInterface({ input: host.stdout }).on('line', (line) => {
        const { id, result, error } = JSON.parse(line)
        const { resolve, reject } = waiting.get(id)
        waiting.delete(id)
        if (error === undefined) {
            resolve(result)
        } else {
            reject(new Error(error))
        }
    })
    host.on('exit', (code) => {
        for (const { reject } of waiting.values()) {
            reject(new Error(`The host stopped with code ${code}`))
        }
    })

    const run = (command, fields = {}) =>
        new Promise((resolve, reject) => {
            const id = nextId++
            waiting.set(id, { resolve, reject })
            host.stdin.write(`${JSON.stringify({ id, command, ...fields })}\n`)
        })
    return { run, stop: () => host.kill() }
}
