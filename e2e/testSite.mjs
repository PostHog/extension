import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'

// The colors tell from a picture of the page whether its image and its style sheet loaded.
export const IMAGE_COLOR = [255, 0, 0]
export const NARROW_PAGE_COLOR = [0, 255, 0]
export const WIDE_PAGE_COLOR = [0, 0, 255]

const PAGE = `<!doctype html>
<title>Example site</title>
<link rel="stylesheet" href="/style.css">
<img src="/logo.svg" alt="" width="40" height="40">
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

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1">
<rect width="1" height="1" fill="${rgb(IMAGE_COLOR)}"/></svg>`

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
    '/logo.svg': { headers: { 'Content-Type': 'image/svg+xml' }, content: LOGO },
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
