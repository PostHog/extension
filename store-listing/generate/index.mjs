/**
 * Draws the images in `store-listing/`: the built extension on the live example site https://www.twig.com, with made-up
 * PostHog data. Run it with `pnpm store-listing`, after `pnpm build`. See "Store listing" in the README.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

import { captureSite } from './captureSite.mjs'
import { screenshotHtml, tileHtml } from './compose.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const outDir = path.join(root, 'store-listing')
const extensionDir = path.join(root, 'dist/chrome')
if (!fs.existsSync(path.join(extensionDir, 'panel.html'))) {
    throw new Error('Build the extension first: pnpm build')
}

const byDataAttr = (name) => `[data-attr="${name}"]`

async function openTool(panel, mode) {
    await panel.locator(byDataAttr(`toolbar-extension-mode-${mode}`)).click()
    // Keeps the hover style of the click out of the picture.
    await panel.mouse.move(200, 745)
}

const SHOTS = {
    home: async ({ panel }) => {
        await panel.mouse.move(200, 745)
        await panel.waitForTimeout(500)
    },
    events: async ({ site, panel }) => {
        await openTool(panel, 'events')
        await panel.locator(byDataAttr('toolbar-extension-events-search')).waitFor()
        const events = [
            ['destination_searched', { destination: 'Adirondacks' }],
            ['trip_dates_selected', { nights: 3 }],
            ['stay_viewed', { stay: "Flamingo's Envy" }],
            ['stay_saved', { stay: 'Le Nid Chic' }],
            ['stay_viewed', { stay: 'Adiron-shack' }],
            ['trip_searched', { destination: 'Adirondacks', guests: 2, nights: 3 }],
        ]
        for (const [event, properties] of events) {
            await site.evaluate(([name, props]) => window.posthog.capture(name, props), [event, properties])
            await site.waitForTimeout(700)
        }
        await panel.getByRole('button', { name: 'Hide', exact: true }).click()
        await panel.getByText('Hide PostHog properties').click()
        await panel.getByText('Hide PostHog flags').click()
        await panel.keyboard.press('Escape')
        await panel.getByText('trip_searched').click()
        await panel.mouse.move(200, 745)
        await panel.waitForTimeout(700)
    },
    inspect: async ({ site, panel }) => {
        await openTool(panel, 'inspect')
        const box = await site.locator('.vac-trip-search-submit').boundingBox()
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
        await site.mouse.move(x - 5, y - 5)
        await site.mouse.move(x, y)
        await panel.getByText('Hovered element').waitFor()
        await site.mouse.click(x, y)
        await panel.getByText('Selected element').waitFor()
        await site.waitForTimeout(500)
    },
    heatmaps: async ({ site, panel }) => {
        await openTool(panel, 'heatmap')
        await panel.getByText('elements /').waitFor()
        // A pointer over an element would fade the counts of the others.
        await site.mouse.move(20, 200)
        await site.waitForTimeout(1500)
    },
    // Last, because the flag changes the headline of the site.
    flags: async ({ site, panel }) => {
        await openTool(panel, 'flags')
        await panel.getByText('cozy').click()
        await site.getByText('Find your next nest.').waitFor()
        await panel.mouse.move(200, 745)
        await panel.waitForTimeout(500)
    },
}

const SCREEN = { width: 1280, height: 800 }
const SCREENSHOTS = [
    {
        file: 'screenshot-1-side-panel.png',
        shot: 'home',
        title: 'PostHog, [next to your website]',
        subtitle: 'Every toolbar tool in a side panel, on the page you have open',
    },
    {
        file: 'screenshot-2-feature-flags.png',
        shot: 'flags',
        title: 'Override [feature flags] on the page',
        subtitle: 'Try each variant and payload in your browser, without changing code',
    },
    {
        file: 'screenshot-3-events.png',
        shot: 'events',
        title: 'Watch [events] as they happen',
        subtitle: 'Check every event and property posthog-js sends from the page',
    },
    {
        file: 'screenshot-4-inspect.png',
        shot: 'inspect',
        title: 'Inspect [any element]',
        subtitle: 'See its selector and its actions, then create an action from it',
    },
    {
        file: 'screenshot-5-heatmaps.png',
        shot: 'heatmaps',
        title: 'See [where people click]',
        subtitle: 'Heatmaps, clickmaps and scroll depth on your live site',
    },
]

const TILES = [
    {
        file: 'marquee-promo-tile.png',
        shot: 'heatmaps',
        width: 1400,
        height: 560,
        padding: 72,
        logoWidth: 300,
        taglineSize: 58,
        windowLeft: 560,
        windowTop: 64,
        windowScale: 0.72,
        hog: { left: 350, bottom: -56, size: 260 },
    },
    {
        file: 'small-promo-tile.png',
        width: 440,
        height: 280,
        padding: 28,
        logoWidth: 180,
        taglineSize: 30,
        hog: { left: 212, bottom: -26, size: 250 },
    },
]

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'posthog-extension-store-listing-'))
const shots = await captureSite({ extensionDir, workDir, shots: SHOTS })
const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }
)
try {
    const images = [
        ...SCREENSHOTS.map((image) => ({ ...image, ...SCREEN, html: screenshotHtml })),
        ...TILES.map((image) => ({ ...image, html: tileHtml })),
    ]
    for (const { file, html, ...image } of images) {
        // The store wants these exact sizes in 24-bit PNG without alpha, which a Chromium screenshot at 1x gives.
        const page = await browser.newPage({
            viewport: { width: image.width, height: image.height },
            deviceScaleFactor: 1,
        })
        const htmlFile = path.join(workDir, `${path.basename(file, '.png')}.html`)
        fs.writeFileSync(htmlFile, html({ ...image, shot: shots[image.shot] }))
        await page.goto(`file://${htmlFile}`)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: path.join(outDir, file) })
        await page.close()
        console.info(`Drew store-listing/${file}`)
    }
} finally {
    await browser.close()
    fs.rmSync(workDir, { recursive: true, force: true })
}
