import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { chromium } from 'playwright'

import { startMockPostHog } from '../../e2e/mockPostHog.mjs'
import { ACTIONS, CLICKS, FLAGS, SITE_ORIGIN, PANEL_CONTEXT, TEAM_ID } from './data.mjs'

export const SITE_SIZE = { width: 960, height: 760 }
export const PANEL_SIZE = { width: 400, height: 760 }

const posthogJs = createRequire(import.meta.url).resolve('posthog-js/dist/array.full.no-external.js')

/** A certificate for this run only, so the browser can reach the mock under PostHog's own hosts. */
function createCertificate(folder) {
    const key = path.join(folder, 'key.pem')
    const cert = path.join(folder, 'cert.pem')
    execFileSync(
        'openssl',
        [
            'req',
            '-x509',
            '-newkey',
            'rsa:2048',
            '-nodes',
            '-days',
            '1',
            '-subj',
            '/CN=localhost',
            '-keyout',
            key,
            '-out',
            cert,
        ],
        { stdio: 'ignore' }
    )
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) }
}

/** Runs in the site before its own scripts: starts posthog-js, and applies the flags the images turn on. */
function startSite({ flags }) {
    window.posthog.init('phc_example', {
        api_host: 'https://us.i.posthog.com',
        bootstrap: { distinctID: 'example-visitor', featureFlags: flags },
        persistence: 'memory',
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        capture_heatmaps: true,
        // posthog-js drops the events of a headless browser as bot traffic.
        opt_out_useragent_filter: true,
        capture_performance: { web_vitals: true },
    })
    const applyFlags = () => {
        const title = document.querySelector('h1')
        if (title && window.posthog.getFeatureFlag('homepage-headline', { send_event: false }) === 'cozy') {
            title.textContent = 'Find your next nest.'
        }
    }

    window.addEventListener('load', () => window.posthog.onFeatureFlags(applyFlags))
}

/** Describes an element the way posthog-js does in an autocapture event. */
function describeElements(clicks) {
    const describe = (element, order) => {
        const siblings = [...element.parentElement.children]
        return {
            tag_name: element.tagName.toLowerCase(),
            text: element.textContent.trim().slice(0, 100),
            href: element.getAttribute('href') ?? undefined,
            attr_id: element.id || undefined,
            attr_class: [...element.classList],
            attributes: {},
            nth_child: siblings.indexOf(element) + 1,
            nth_of_type: siblings.filter((sibling) => sibling.tagName === element.tagName).indexOf(element) + 1,
            order,
        }
    }

    const found = clicks.map((click) => ({ ...click, element: document.querySelector(click.selector) }))
    const missing = found.filter(({ element }) => !element).map(({ selector }) => selector)
    if (missing.length) {
        throw new Error(`The site has no ${missing.join(', ')}`)
    }

    return found.map(({ element, autocapture, rageclick }) => {
        const elements = []
        for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
            elements.push(describe(node, elements.length))
        }

        const box = element.getBoundingClientRect()
        return {
            autocapture,
            rageclick,
            elements,
            box: { x: box.x + window.scrollX, y: box.y + window.scrollY, width: box.width, height: box.height },
        }
    })
}

/** Spreads the clicks of each element around its middle. The seed is fixed, so every run draws the same heatmap. */
function heatmapPoints(described) {
    let seed = 7
    const random = () => {
        seed = (seed * 16807) % 2147483647
        return seed / 2147483647
    }

    const spread = () => (random() + random() + random()) / 3 - 0.5
    return described.flatMap(({ autocapture, box }) =>
        Array.from({ length: 24 }, () => ({
            count: Math.ceil((autocapture / 60) * random()),
            pointer_relative_x: (box.x + box.width * (0.5 + spread() * 0.9)) / SITE_SIZE.width,
            pointer_y: Math.round(box.y + box.height * (0.5 + spread() * 0.9)),
            pointer_target_fixed: false,
        }))
    )
}

const toStats = (described) =>
    described.flatMap(({ autocapture, rageclick, elements }, index) => [
        { count: autocapture, hash: `click-${index}`, type: '$autocapture', elements },
        ...(rageclick ? [{ count: rageclick, hash: `rage-${index}`, type: '$rageclick', elements }] : []),
    ])

/** Runs the built extension on the live example site against a mock of PostHog, and returns the picture of each tool. */
export async function captureSite({ extensionDir, workDir, shots }) {
    const apiAnswers = {
        'actions/': { results: ACTIONS, next: null },
        'feature_flags/my_flags': FLAGS.map(({ id, key, value, variants = [] }) => ({
            feature_flag: {
                id,
                key,
                name: '',
                active: true,
                filters: {
                    groups: [],
                    ...(variants.length && {
                        multivariate: {
                            variants: variants.map((variant) => ({
                                key: variant,
                                rollout_percentage: 100 / variants.length,
                            })),
                        },
                    }),
                },
            },
            value,
        })),
    }
    const mock = await startMockPostHog(SITE_ORIGIN, {
        tls: createCertificate(workDir),
        context: PANEL_CONTEXT,
        apiAnswers,
    })
    mock.state.scopedTeams = [TEAM_ID]
    const browser = await chromium.launchPersistentContext(path.join(workDir, 'profile'), {
        ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }),
        headless: true,
        viewport: SITE_SIZE,
        deviceScaleFactor: 2,
        colorScheme: 'light',
        ignoreHTTPSErrors: true,
        args: [
            `--disable-extensions-except=${extensionDir}`,
            `--load-extension=${extensionDir}`,
            // Every PostHog host is the mock, so nothing here reaches a real project.
            `--host-resolver-rules=MAP *.posthog.com localhost:${mock.port}, MAP posthog.com localhost:${mock.port}`,
            '--ignore-certificate-errors',
        ],
    })
    try {
        const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent('serviceworker'))
        const extensionId = new URL(worker.url()).host

        const site = await browser.newPage()
        await site.addInitScript({ path: posthogJs })
        await site.addInitScript(startSite, { flags: Object.fromEntries(FLAGS.map(({ key, value }) => [key, value])) })
        await site.goto(SITE_ORIGIN, { waitUntil: 'load' })
        // The site's own developer sidebar would sit next to the side panel.
        await site.addStyleTag({
            content:
                '.vac-tool-rail { display: none !important } .vac-has-tool-rail { padding-right: 0 !important; margin-right: 0 !important }',
        })
        await site.waitForLoadState('networkidle')
        const described = await site.evaluate(describeElements, CLICKS)
        apiAnswers['elements/stats/'] = { results: toStats(described), next: null }
        apiAnswers['heatmaps/'] = { results: heatmapPoints(described) }

        // Chrome opens a side panel only for a click on its own toolbar, so the panel runs in a tab of the same window.
        const panel = await browser.newPage()
        await panel.setViewportSize(PANEL_SIZE)
        await panel.goto(`chrome-extension://${extensionId}/panel.html`)
        await site.bringToFront()
        await panel.locator('[data-attr="toolbar-extension-connect"]').click({ timeout: 10_000 })
        await panel.locator('[data-attr="toolbar-extension-mode-inspect"]').waitFor()

        const files = {}
        for (const [name, run] of Object.entries(shots)) {
            await run({ site, panel })
            files[name] = {
                site: path.join(workDir, `${name}-site.png`),
                panel: path.join(workDir, `${name}-panel.png`),
            }
            await site.screenshot({ path: files[name].site })
            await panel.screenshot({ path: files[name].panel })
        }

        return files
    } finally {
        await browser.close()
        mock.stop()
    }
}
