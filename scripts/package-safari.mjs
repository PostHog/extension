// Puts the Safari build in a Mac app, because the App Store takes a Safari extension only inside one, and checks it.
//
//   node scripts/package-safari.mjs <safari build folder> <output folder> <build number>
//
// It registers a second PostHog extension with Safari on the Mac it runs on. "Set up releases" in README.md says how to
// undo that.
//
// Writes `PostHog.xcarchive` to the output folder. Needs macOS with Xcode, and no Apple account: the archive has only a
// local signature, which `publish-safari.mjs` replaces. The release workflow runs this without installing dependencies,
// so it uses only what Node and Xcode have.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const APP_NAME = 'PostHog'
const APP_ID = 'com.posthog.extension'
const EXTENSION_ID = `${APP_ID}.Extension`
const APPLE_TEAM_ID = '2ZQLYN8HTB'
const OLDEST_MACOS = '13.0'
const CATEGORY = 'public.app-category.developer-tools'
const ARCHITECTURES = ['arm64', 'x86_64']
const ICON = path.join(import.meta.dirname, 'safari-app-icon.png')

const [buildFolder, outFolder, buildNumber] = process.argv.slice(2)
if (!buildFolder || !outFolder || !buildNumber) {
    throw new Error('Usage: node scripts/package-safari.mjs <safari build folder> <output folder> <build number>')
}

const { version } = JSON.parse(fs.readFileSync(path.join(buildFolder, 'manifest.json'), 'utf8'))
const archive = path.join(outFolder, `${APP_NAME}.xcarchive`)

/**
 * @param {string} command
 * @param {string[]} args
 */
const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' })

/**
 * @param {string} command
 * @param {string[]} args
 */
const read = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: 'pipe' }).trim()

function createProject() {
    run('xcrun', [
        'safari-web-extension-packager',
        buildFolder,
        '--project-location',
        outFolder,
        '--app-name',
        APP_NAME,
        '--bundle-identifier',
        APP_ID,
        '--macos-only',
        '--copy-resources',
        '--no-open',
        '--no-prompt',
        '--force',
    ])
    return path.join(outFolder, APP_NAME)
}

/**
 * The packager shrinks the extension's icon onto a gray tile, so this replaces every size of it.
 *
 * @param {string} project
 */
function replaceIcons(project) {
    const appFolder = path.join(project, APP_NAME)
    const iconSet = path.join(appFolder, 'Assets.xcassets/AppIcon.appiconset')
    const icons = fs.readdirSync(iconSet).filter((file) => file.endsWith('.png'))
    assert.notEqual(icons.length, 0, `${iconSet} has no icons`)

    for (const file of icons) {
        const icon = path.join(iconSet, file)
        const size = read('sips', ['-g', 'pixelWidth', icon]).split(' ').at(-1)
        assert.match(size ?? '', /^\d+$/)
        read('sips', ['-z', String(size), String(size), ICON, '--out', icon])
    }

    fs.copyFileSync(ICON, path.join(appFolder, 'Resources/Icon.png'))
}

/** @param {string} project */
function buildArchive(project) {
    // Settings here win over the project's, whose format depends on the version of Xcode. They apply to the app and to the
    // extension in it, so the bundle ID comes from a setting named after each target.
    const settings = {
        PRODUCT_BUNDLE_IDENTIFIER: '$(BUNDLE_ID_OF_$(TARGET_NAME:c99extidentifier))',
        BUNDLE_ID_OF_PostHog: APP_ID,
        BUNDLE_ID_OF_PostHog_Extension: EXTENSION_ID,
        MARKETING_VERSION: version,
        CURRENT_PROJECT_VERSION: buildNumber,
        MACOSX_DEPLOYMENT_TARGET: OLDEST_MACOS,
        INFOPLIST_KEY_LSApplicationCategoryType: CATEGORY,
        INFOPLIST_KEY_NSHumanReadableCopyright: `${new Date().getFullYear()} PostHog Inc.`,
        // The extension encrypts only with the browser's own functions. Without this answer, App Store Connect asks a person
        // about each build.
        INFOPLIST_KEY_ITSAppUsesNonExemptEncryption: 'NO',
        DEVELOPMENT_TEAM: APPLE_TEAM_ID,
        // A local signature needs no certificate. Without any, the archive would lose the sandbox entitlements, which the
        // App Store asks for.
        CODE_SIGN_STYLE: 'Manual',
        CODE_SIGN_IDENTITY: '-',
    }
    run('xcodebuild', [
        'archive',
        '-project',
        path.join(project, `${APP_NAME}.xcodeproj`),
        '-scheme',
        APP_NAME,
        '-configuration',
        'Release',
        '-destination',
        'generic/platform=macOS',
        '-derivedDataPath',
        path.join(outFolder, 'derived'),
        '-archivePath',
        archive,
        '-quiet',
        ...Object.entries(settings).map(([name, value]) => `${name}=${value}`),
    ])
}

/**
 * @param {string} bundle
 * @param {string} bundleId
 */
function checkBundle(bundle, bundleId) {
    /** @param {string} key */
    const readInfo = (key) => read('plutil', ['-extract', key, 'raw', path.join(bundle, 'Contents/Info.plist')])

    assert.equal(readInfo('CFBundleIdentifier'), bundleId)
    assert.equal(readInfo('CFBundleShortVersionString'), version)
    assert.equal(readInfo('CFBundleVersion'), buildNumber)
    assert.equal(readInfo('LSMinimumSystemVersion'), OLDEST_MACOS)
    assert.equal(readInfo('LSApplicationCategoryType'), CATEGORY)
    assert.equal(readInfo('ITSAppUsesNonExemptEncryption'), 'false')

    const executable = path.join(bundle, 'Contents/MacOS', readInfo('CFBundleExecutable'))
    assert.deepEqual(read('lipo', ['-archs', executable]).split(' ').sort(), ARCHITECTURES)

    const entitlements = read('codesign', ['--display', '--entitlements', '-', '--xml', bundle])
    assert.match(entitlements, /<key>com\.apple\.security\.app-sandbox<\/key>\s*<true\/>/)
}

function checkArchive() {
    const app = path.join(archive, 'Products/Applications', `${APP_NAME}.app`)
    const extension = path.join(app, 'Contents/PlugIns', `${APP_NAME} Extension.appex`)
    checkBundle(app, APP_ID)
    checkBundle(extension, EXTENSION_ID)

    // Prints each difference, and fails when it finds one.
    run('diff', ['-r', buildFolder, path.join(extension, 'Contents/Resources')])
}

const project = createProject()
replaceIcons(project)
buildArchive(project)
checkArchive()
console.log(`Packaged version ${version}, build ${buildNumber}, in ${archive}`)
