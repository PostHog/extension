import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import zlib from 'node:zlib'

// The colors tell from a picture of the page whether its image and its style sheet loaded.
export const IMAGE_COLOR = [255, 0, 0]
export const NARROW_PAGE_COLOR = [0, 255, 0]
export const WIDE_PAGE_COLOR = [0, 0, 255]

const PAGE = `<!doctype html>
<title>Example site</title>
<link rel="stylesheet" href="/style.css">
<img src="/logo.png" alt="" width="40" height="40">
<h1>Pricing</h1>
<button id="sign-up" data-attr="sign-up">Sign up</button>
<p>Plans for every team.</p>`

const POSTHOG_PAGE = `${PAGE}
<script src="/posthog.js"></script>`

// The website's own posthog-js. It sends nothing, because this site is not a PostHog.
const POSTHOG_SCRIPT = `${fs.readFileSync(createRequire(import.meta.url).resolve('posthog-js/dist/array.js'), 'utf8')}
posthog.init('phc_test_site', {
    api_host: location.origin,
    advanced_disable_flags: true,
    autocapture: false,
    capture_pageview: false,
    disable_external_dependency_loading: true,
    bootstrap: { featureFlags: { 'new-checkout': true } },
})`

const rgb = (color) => `rgb(${color.join(',')})`

const STYLE = `
body { margin: 0; background: ${rgb(WIDE_PAGE_COLOR)}; }
@media (max-width: 500px) { body { background: ${rgb(NARROW_PAGE_COLOR)}; } }`

// Large enough that WebKit decodes it after the page has loaded, so a picture of the page can miss it.
const LOGO_SIZE = 1400

function pngChunk(type, data) {
    const content = Buffer.concat([Buffer.from(type), data])
    const chunk = Buffer.alloc(content.length + 8)
    chunk.writeUInt32BE(data.length)
    content.copy(chunk, 4)
    chunk.writeUInt32BE(zlib.crc32(content), content.length + 4)
    return chunk
}

/** A square PNG of one color. */
function solidPng(size, color) {
    const header = Buffer.alloc(13)
    header.writeUInt32BE(size, 0)
    header.writeUInt32BE(size, 4)
    // 8 bits per channel, RGB
    header.set([8, 2], 8)

    // Each row starts with the number of its filter, and 0 is none.
    const row = Buffer.from([0, ...Array.from({ length: size }, () => color).flat()])
    const rows = Buffer.concat(Array.from({ length: size }, () => row))

    return Buffer.concat([
        Buffer.from([0x89, ...Buffer.from('PNG\r\n'), 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(rows)),
        pngChunk('IEND', Buffer.alloc(0)),
    ])
}

const LOGO = solidPng(LOGO_SIZE, IMAGE_COLOR)

const html = (content, scripts) => ({
    headers: {
        'Content-Type': 'text/html',
        'Content-Security-Policy': `default-src 'self'; script-src ${scripts}; style-src 'self'`,
    },
    content,
})

const FILES = {
    '/': html(PAGE, "'none'"),
    '/with-posthog': html(POSTHOG_PAGE, "'self'"),
    '/posthog.js': { headers: { 'Content-Type': 'text/javascript' }, content: POSTHOG_SCRIPT },
    '/style.css': { headers: { 'Content-Type': 'text/css' }, content: STYLE },
    '/logo.png': { headers: { 'Content-Type': 'image/png' }, content: LOGO },
}

/** A website with a strict policy, so the tools must not depend on what a site allows. */
export async function startTestSite({ imageSources = "'self'" } = {}) {
    const server = http.createServer((request, response) => {
        const { headers, content } = FILES[request.url] ?? FILES['/']
        const policy = headers['Content-Security-Policy']
        response
            .writeHead(200, {
                ...headers,
                ...(policy && { 'Content-Security-Policy': `${policy}; img-src ${imageSources}` }),
            })
            .end(content)
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

    const url = `http://127.0.0.1:${server.address().port}/`
    return { url, urlWithPostHog: `${url}with-posthog`, stop: () => server.close() }
}
