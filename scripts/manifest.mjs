const ICONS = {
    16: 'icons/favicon-16x16.png',
    32: 'icons/favicon-32x32.png',
    128: 'icons/posthog-128x128.png',
    192: 'icons/android-chrome-192x192.png',
}

export const ICON_FILES = Object.values(ICONS)

const EVERY_SITE = ['http://*/*', 'https://*/*']

/** @param {string} version */
export function buildManifest(version) {
    return {
        manifest_version: 3,
        name: 'PostHog',
        description: 'Use the PostHog toolbar in a side panel next to your website.',
        version,
        icons: ICONS,
        action: {
            default_title: 'Open PostHog',
            default_icon: ICONS,
        },
        permissions: ['identity', 'scripting', 'storage', 'sidePanel'],
        // Every site, because the panel follows the active tab without a click on the extension button, which
        // `activeTab` needs.
        host_permissions: EVERY_SITE,
        web_accessible_resources: [{ resources: ['content.css', 'assets/*'], matches: EVERY_SITE }],
        side_panel: { default_path: 'panel.html' },
        // The PostHog app asks whether the extension is installed, and asks it to open an authorized URL. Only the cloud
        // app hosts, because a sender also sets the extension's PostHog host.
        externally_connectable: {
            matches: ['https://us.posthog.com/*', 'https://eu.posthog.com/*', 'https://app.posthog.com/*'],
        },
        // The first release that keeps the service worker alive while the sign-in window is open, and that opens the
        // panel from the toolbar button.
        minimum_chrome_version: '116',
        background: { service_worker: 'background.js' },
    }
}
