// Builds the extension:
//
//   dist/chrome/                         the folder to load unpacked in Chrome
//   dist/firefox/                        the folder to load as a temporary add-on in Firefox
//   dist/safari/                         the folder to add as a temporary extension in Safari
//   dist/posthog-extension-chrome-*.zip    the package for the Chrome Web Store
//   dist/posthog-extension-firefox-*.zip   the package for addons.mozilla.org
//   dist/posthog-extension-safari-*.zip    the upload for App Store Connect
//
// All browsers run the same files. Only the manifest differs.
// `--watch` rebuilds the folders on every change and skips minification and the zips.

import tailwindcss from '@tailwindcss/postcss'
import autoprefixer from 'autoprefixer'
import cssnano from 'cssnano'
import { context } from 'esbuild'
import { sassPlugin } from 'esbuild-sass-plugin'
import { zipSync } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import postcssPresetEnv from 'postcss-preset-env'

import { STORE_PUBLIC_KEY, buildManifest, iconFiles } from './manifest.mjs'

const root = path.resolve(import.meta.dirname, '..')
const distDir = path.join(root, 'dist')
const outDir = path.join(distDir, 'chrome')
const watch = process.argv.includes('--watch')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

// Mozilla's reviewers rebuild the package and compare it, so it must not carry the time of the build.
const ZIP_ENTRY_DATE = new Date(2020, 0, 1)

const PUBLISHED_CLIENT_ID = 'https://posthog.com/.well-known/oauth/browser-extension/client-metadata.json'

// PostHog refuses it until the client metadata above lists it.
const SAFARI_REDIRECT_URI = 'https://posthog.com/oauth/browser-extension/callback'

const postcssPlugins = [tailwindcss, autoprefixer, postcssPresetEnv({ stage: 0 }), ...(watch ? [] : [cssnano()])]

const TAILWIND_STYLES = path.join(root, 'src/styles/tailwind.css')

/**
 * Browsers ignore `@property` in a shadow root, so there Tailwind's border, shadow and translate classes miss their
 * defaults and do nothing. This turns on the plain copy of the defaults that Tailwind keeps for old browsers.
 *
 * @param {string} css
 */
function applyTailwindDefaults(css) {
    const applied = css.replace(/(@layer properties\s*\{\s*)@supports[^{]*\{/, '$1@media all{')
    if (applied === css) {
        throw new Error('Found no Tailwind defaults to apply in the page overlay. Did the output of Tailwind change?')
    }

    return applied
}

/** @param {{ inShadowRoot: boolean }} options */
function stylesPlugin({ inShadowRoot }) {
    return sassPlugin({
        async transform(source, _resolveDir, filePath) {
            const { css } = await postcss(postcssPlugins).process(source, { from: filePath })
            const contents = inShadowRoot && filePath === TAILWIND_STYLES ? applyTailwindDefaults(css) : css
            return { contents, loader: 'css' }
        },
    })
}

/** @type {import('esbuild').BuildOptions} */
const sharedOptions = {
    absWorkingDir: root,
    bundle: true,
    outdir: outDir,
    // panel.html, the manifest and the panel name these files, so they carry no hash.
    entryNames: '[name]',
    assetNames: 'assets/[name]-[hash]',
    minify: !watch,
    sourcemap: watch ? 'inline' : false,
    target: 'es2021',
    legalComments: 'none',
    loader: { '.svg': 'dataurl', '.woff': 'file', '.woff2': 'file' },
    define: {
        global: 'globalThis',
        'process.env.NODE_ENV': watch ? '"development"' : '"production"',
        __POSTHOG_EXTENSION_CLIENT_ID__: JSON.stringify(process.env.EXTENSION_OAUTH_CLIENT_ID || PUBLISHED_CLIENT_ID),
        __POSTHOG_EXTENSION_SAFARI_REDIRECT_URI__: JSON.stringify(
            process.env.EXTENSION_SAFARI_REDIRECT_URI || SAFARI_REDIRECT_URI
        ),
    },
    logLevel: 'info',
}

/** @type {import('esbuild').BuildOptions[]} */
const builds = [
    {
        ...sharedOptions,
        entryPoints: { panel: 'src/panel.tsx' },
        plugins: [stylesPlugin({ inShadowRoot: false })],
        format: 'esm',
        splitting: true,
        chunkNames: 'chunks/[name]-[hash]',
    },
    // Chrome runs these as classic scripts, so each one is a single file.
    {
        ...sharedOptions,
        entryPoints: {
            background: 'src/background.ts',
            content: 'src/content.tsx',
            'page-agent': 'src/pageAgent.ts',
        },
        plugins: [stylesPlugin({ inShadowRoot: true })],
        format: 'iife',
    },
]

/** @param {object} value */
function toJson(value) {
    return `${JSON.stringify(value, null, 4)}\n`
}

/**
 * @param {string} folder
 * @param {ReturnType<typeof buildManifest> & { key?: string }} manifest
 */
function writeManifest(folder, manifest) {
    for (const icon of iconFiles(manifest)) {
        fs.mkdirSync(path.dirname(path.join(folder, icon)), { recursive: true })
        fs.copyFileSync(path.join(root, 'public', icon), path.join(folder, icon))
    }

    fs.writeFileSync(path.join(folder, 'manifest.json'), toJson(manifest))
}

function copyStaticFiles() {
    fs.copyFileSync(path.join(root, 'src/panel.html'), path.join(outDir, 'panel.html'))
    writeManifest(outDir, { ...buildManifest(version, 'chrome'), key: STORE_PUBLIC_KEY })
}

const COPIED_BROWSERS = /** @type {const} */ (['firefox', 'safari'])

function copyToOtherBrowsers() {
    for (const browser of COPIED_BROWSERS) {
        const folder = path.join(distDir, browser)
        fs.cpSync(outDir, folder, { recursive: true })
        writeManifest(folder, buildManifest(version, browser))
    }
}

/**
 * @param {'chrome' | 'firefox' | 'safari'} browser
 */
function writeZip(browser) {
    const folder = path.join(distDir, browser)
    const filePaths = fs
        .readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
        .sort()
    const files = Object.fromEntries(
        filePaths.map((filePath) => [
            path.relative(folder, filePath).split(path.sep).join('/'),
            fs.readFileSync(filePath),
        ])
    )
    files['manifest.json'] = Buffer.from(toJson(buildManifest(version, browser)))
    fs.writeFileSync(
        path.join(distDir, `posthog-extension-${browser}-${version}.zip`),
        zipSync(files, { mtime: ZIP_ENTRY_DATE })
    )
}

fs.rmSync(distDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })
copyStaticFiles()

/** @type {import('esbuild').Plugin} */
const otherBrowsersPlugin = {
    name: 'other-browsers',
    setup: (build) => build.onEnd(copyToOtherBrowsers),
}

const contexts = await Promise.all(
    builds.map((options) =>
        context(watch ? { ...options, plugins: [...(options.plugins ?? []), otherBrowsersPlugin] } : options)
    )
)
if (watch) {
    await Promise.all(contexts.map((build) => build.watch()))
} else {
    try {
        await Promise.all(contexts.map((build) => build.rebuild()))
    } finally {
        await Promise.all(contexts.map((build) => build.dispose()))
    }

    copyToOtherBrowsers()
    writeZip('chrome')
    COPIED_BROWSERS.forEach(writeZip)
}
