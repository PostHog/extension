// Builds the extension:
//
//   dist/chrome/                         the folder to load unpacked in Chrome
//   dist/firefox/                        the folder to load as a temporary add-on in Firefox
//   dist/posthog-toolbar-chrome-*.zip    the package for the Chrome Web Store
//   dist/posthog-toolbar-firefox-*.zip   the package for addons.mozilla.org
//
// Both browsers run the same files. Only the manifest differs.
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

import { ICON_FILES, STORE_PUBLIC_KEY, buildManifest } from './manifest.mjs'

const root = path.resolve(import.meta.dirname, '..')
const distDir = path.join(root, 'dist')
const outDir = path.join(distDir, 'chrome')
const firefoxDir = path.join(distDir, 'firefox')
const watch = process.argv.includes('--watch')
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

// Mozilla's reviewers rebuild the package and compare it, so it must not carry the time of the build.
const ZIP_ENTRY_DATE = new Date(2020, 0, 1)

const PUBLISHED_CLIENT_ID = 'https://posthog.com/.well-known/oauth/browser-extension/client-metadata.json'

const postcssPlugins = [
    tailwindcss,
    autoprefixer,
    postcssPresetEnv({ stage: 0 }),
    ...(watch ? [] : [cssnano({ preset: 'default' })]),
]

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
    },
    plugins: [
        sassPlugin({
            async transform(source, _resolveDir, filePath) {
                const { css } = await postcss(postcssPlugins).process(source, { from: filePath })
                return { contents: css, loader: 'css' }
            },
        }),
    ],
    logLevel: 'info',
}

/** @type {import('esbuild').BuildOptions[]} */
const builds = [
    {
        ...sharedOptions,
        entryPoints: { panel: 'src/panel.tsx' },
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
        format: 'iife',
    },
]

/** @param {object} value */
function toJson(value) {
    return `${JSON.stringify(value, null, 4)}\n`
}

function copyStaticFiles() {
    fs.copyFileSync(path.join(root, 'src/panel.html'), path.join(outDir, 'panel.html'))
    for (const icon of ICON_FILES) {
        fs.mkdirSync(path.dirname(path.join(outDir, icon)), { recursive: true })
        fs.copyFileSync(path.join(root, 'public', icon), path.join(outDir, icon))
    }

    const manifest = { ...buildManifest(version, 'chrome'), key: STORE_PUBLIC_KEY }
    fs.writeFileSync(path.join(outDir, 'manifest.json'), toJson(manifest))
}

function writeFirefoxFolder() {
    fs.cpSync(outDir, firefoxDir, { recursive: true })
    fs.writeFileSync(path.join(firefoxDir, 'manifest.json'), toJson(buildManifest(version, 'firefox')))
}

/**
 * @param {'chrome' | 'firefox'} browser
 * @param {string} folder
 */
function writeZip(browser, folder) {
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
        path.join(distDir, `posthog-toolbar-${browser}-${version}.zip`),
        zipSync(files, { mtime: ZIP_ENTRY_DATE })
    )
}

fs.rmSync(distDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })
copyStaticFiles()

/** @type {import('esbuild').Plugin} */
const firefoxFolderPlugin = {
    name: 'firefox-folder',
    setup: (build) => build.onEnd(writeFirefoxFolder),
}

const contexts = await Promise.all(
    builds.map((options) =>
        context(watch ? { ...options, plugins: [...(options.plugins ?? []), firefoxFolderPlugin] } : options)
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

    writeFirefoxFolder()
    writeZip('chrome', outDir)
    writeZip('firefox', firefoxDir)
}
