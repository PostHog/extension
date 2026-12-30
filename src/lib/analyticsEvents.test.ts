import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { ANALYTICS_EVENTS } from './analyticsEvents'

const root = path.resolve(import.meta.dirname, '../..')
const sources = new Map(
    globSync('src/**/*.{ts,tsx}', { cwd: root })
        .filter((file) => file !== path.normalize('src/lib/analyticsEvents.ts'))
        .map((file) => [file, readFileSync(path.join(root, file), 'utf8')])
)

function filesWith(pattern: RegExp): string[] {
    return [...sources].filter(([, source]) => pattern.test(source)).map(([file]) => file)
}

describe('ANALYTICS_EVENTS', () => {
    it('is the only place that spells out an event name', () => {
        const eventNames = Object.values(ANALYTICS_EVENTS).join('|')

        expect(filesWith(new RegExp(`['"\`](${eventNames})['"\`]`))).toEqual([])
    })

    it('has every event the extension captures', () => {
        const captureOfAnotherName = /internalPosthog\.capture\((?!\)|\s*[A-Z_]+_EVENTS[.[])/

        expect(filesWith(captureOfAnotherName).filter((file) => !file.includes('.test.'))).toEqual([])
    })
})
