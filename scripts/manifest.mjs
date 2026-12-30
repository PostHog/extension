const ICONS = {
    16: 'icons/favicon-16x16.png',
    32: 'icons/favicon-32x32.png',
    128: 'icons/posthog-128x128.png',
    192: 'icons/android-chrome-192x192.png',
}

// Mac app icons are this large, and the app for Safari takes its icon from the manifest.
const SAFARI_ICONS = { ...ICONS, 1024: 'icons/posthog-1024x1024.png' }

/**
 * The public key of the Chrome Web Store item. It gives an unpacked build the store's extension ID, which PostHog's
 * sign-in redirects to. The store adds its own key, so the zip for the store leaves it out.
 */
export const STORE_PUBLIC_KEY =
    'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1hnS89T4GzLPup7udqGKJu2hMsQ+wp4E82DbGEe9bKvYVamll3S4zej4dhNpEMiXSmdkesJPr5p4NzuMMeFMpCNv7PjqiEr4sajAsp24Ix8n8tcDKwo1LohOZ8THJwVJfHb7fGwPGy3ij4Ry0f7zrH+USgaC4QUUD/PwLpTTWCFGFDIBJHanuSW6g6qocAU5ZmUMmOG6Qkmj5NF63FAayFqxttJFWvVfdv3H86dJtQ/01ulYfGnf/T8b3FfdfBCxbdYSLkd74S791MWqVi0a3hCMMIGKaA5jXeSOUM/A6R5V+6OULnD7bJ9UVdOZtoAc96ahtXVVSavxPmnhLsbODwIDAQAB'

const EVERY_SITE = ['http://*/*', 'https://*/*']

// Firefox derives the sign-in redirect URL from this ID, and the store never lets it change.
export const FIREFOX_ADDON_ID = 'extension@posthog.com'

/**
 * @param {string} version
 * @param {'chrome' | 'firefox' | 'safari'} browser
 */
export function buildManifest(version, browser) {
    return { ...sharedManifest(version), ...BROWSER_MANIFESTS[browser] }
}

/**
 * The icon files that a manifest names.
 *
 * @param {{ icons: Record<string, string> }} manifest
 */
export const iconFiles = ({ icons }) => Object.values(icons)

/** @param {string} version */
function sharedManifest(version) {
    return {
        manifest_version: 3,
        name: 'PostHog',
        description: 'Heatmaps, feature flags, events and more, in a side panel next to your website.',
        version,
        icons: ICONS,
        action: {
            default_title: 'Open PostHog',
            default_icon: ICONS,
        },
        web_accessible_resources: [{ resources: ['content.css', 'assets/*'], matches: EVERY_SITE }],
    }
}

const PERMISSIONS = ['scripting', 'storage']

// For Firefox, which has no service worker for extensions, and Safari, which can run either. Their default policy also
// upgrades every request to HTTPS, which breaks a self-hosted PostHog on plain HTTP.
const BACKGROUND_PAGE = {
    background: { scripts: ['background.js'] },
    content_security_policy: { extension_pages: "script-src 'self'" },
}

const CHROME_MANIFEST = {
    // Every site, because the panel follows the active tab without a click on the extension button, which `activeTab`
    // needs.
    host_permissions: EVERY_SITE,
    permissions: ['identity', ...PERMISSIONS, 'sidePanel'],
    side_panel: { default_path: 'panel.html' },
    // The PostHog app asks whether the extension is installed, and asks it to open an authorized URL. Only the cloud
    // app hosts, because a sender also sets the extension's PostHog host.
    externally_connectable: {
        matches: ['https://us.posthog.com/*', 'https://eu.posthog.com/*', 'https://app.posthog.com/*'],
    },
    // The first release that keeps the service worker alive while the sign-in window is open, and that opens the
    // panel from the toolbar button.
    minimum_chrome_version: '116',
    // Chrome runs a background script only in a service worker.
    background: { service_worker: 'background.js' },
}

const FIREFOX_MANIFEST = {
    ...BACKGROUND_PAGE,
    // Every site, for the same reason as in Chrome.
    host_permissions: EVERY_SITE,
    permissions: ['identity', ...PERMISSIONS],
    sidebar_action: {
        default_panel: 'panel.html',
        default_title: 'PostHog',
        default_icon: ICONS,
        open_at_install: false,
    },
    browser_specific_settings: {
        gecko: {
            id: FIREFOX_ADDON_ID,
            // The first release that asks for consent to the data collection below.
            strict_min_version: '140.0',
            // "Data collection" in README.md says what each one covers.
            data_collection_permissions: {
                required: ['authenticationInfo', 'browsingActivity', 'websiteContent'],
                optional: ['technicalAndInteraction'],
            },
        },
    },
}

const SAFARI_MANIFEST = {
    ...BACKGROUND_PAGE,
    // Safari has no side panel, so there the panel is a window.
    description: 'Heatmaps, feature flags, events and more, in a panel next to your website.',
    icons: SAFARI_ICONS,
    permissions: PERMISSIONS,
    // Safari starts without access to any site. The panel asks for PostHog and for the project's authorized URLs, never for
    // all of them.
    optional_host_permissions: EVERY_SITE,
    browser_specific_settings: {
        // The first release that loads an extension folder without Xcode, which is how a build gets tested.
        safari: { strict_min_version: '18.4' },
    },
}

const BROWSER_MANIFESTS = { chrome: CHROME_MANIFEST, firefox: FIREFOX_MANIFEST, safari: SAFARI_MANIFEST }
