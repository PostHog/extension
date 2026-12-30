# @posthog/extension

## 0.7.0

### Minor changes

- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) You now connect to PostHog first and choose the project on the consent screen. The extension no longer needs you to be logged in to PostHog in the same browser. You can connect several projects and switch between them in the panel's settings. After this update, everyone connects once more, chooses the PostHog host again if it isn't PostHog Cloud US, and starts from the default settings on each website. That turns **Hide PII** off, so turn it on again before you take a screenshot. You can disconnect a project in the panel's settings, which also revokes its access in PostHog. A self-hosted PostHog needs a version that supports this.
- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) The extension now also builds for Safari 18.4 and later on macOS, where the panel opens in its own window. It sends usage data only if you agree in the panel.
- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) The extension now also runs in Firefox 140 and later, in the sidebar. Usage data stays off there until you allow it.

### Patch changes

- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) Fixed the panel staying on the previous tab when you switch tabs right after opening it.
- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) If you limited which websites the extension can use, the panel now has a button that asks for access to your project's authorized URLs. It names the authorized URLs that are too broad to ask for.
- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) When you turn usage data off, events that were still waiting to be sent are dropped.
- [48dc98c](https://github.com/PostHog/extension/commit/48dc98cadd1581a6a7fda6f0ecdf278fdaf480b7) Fixed an open tool that kept loading after a website changed its URL without loading a new page.
- [42d35c4](https://github.com/PostHog/extension/commit/42d35c4eaef32704c8bcef43b62462e6fc15a84c) The Safari version now has a full-size app icon, and its description matches how the panel opens there. The extension is also a smaller download, because it no longer includes styles it doesn't use.

## 0.6.1

### Patch changes

- [4a6956f](https://github.com/PostHog/extension/commit/4a6956fb5c3c82d14333ddccf1d6a8f80232f678) The extension's description and the messages in the side panel no longer call it the toolbar.

## 0.6.0

### Minor changes

- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) Connecting to a project now opens a PostHog sign-in window. Projects you connected before are signed out once after the update, so click Connect again.
- [5fe9602](https://github.com/PostHog/extension/commit/5fe96020300ce47cc7b4d0d1e83415d7dc716298) The side panel opens on a list of every tool and what it does. Settings, feature flags, events and other results now sit in cards, so each tool is easier to scan.

### Patch changes

- [5fe9602](https://github.com/PostHog/extension/commit/5fe96020300ce47cc7b4d0d1e83415d7dc716298) The extension now keeps your sign-in in its background worker, which sends the requests of the page tools.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) Links from the toolbar to PostHog now open the project you signed in to.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) Hide PII now also covers inputs, text areas, selects, images and embeds that match a masking rule themselves, and inputs masked with `maskInputOptions`. It also follows the masking settings of the PostHog project. It now reaches open shadow roots and same-origin iframes.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) The side panel now uses Quill across all tools, including the action and experiment editors, heatmaps, feature flags, and event debugger.
- [5fe9602](https://github.com/PostHog/extension/commit/5fe96020300ce47cc7b4d0d1e83415d7dc716298) The side panel no longer connects to a project in the background. It signs in only after you click Connect.
- [5fe9602](https://github.com/PostHog/extension/commit/5fe96020300ce47cc7b4d0d1e83415d7dc716298) Signing in from the side panel now checks that the authorization code comes from the PostHog instance it is sent to.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) Hide PII now also covers elements the page blocks from session replay with `session_recording.blockSelector`.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) Switching the project in the side panel settings no longer shows an error when the switch works.
- [5fe9602](https://github.com/PostHog/extension/commit/5fe96020300ce47cc7b4d0d1e83415d7dc716298) Signing in from the side panel no longer follows redirects when it exchanges the authorization code.
- [c693944](https://github.com/PostHog/extension/commit/c69394456255d874a654649ca5c9dbc12fa2bd98) The scroll depth heatmap tooltip now shows how many visits or visitors are behind the percentage.

## 0.5.1

### Patch changes

- [a4b3663912c](https://github.com/PostHog/posthog/commit/a4b3663912c3c672b13d46845ab1144bf6a9e8fe) The toolbar now stays on the project you signed in to, even after you switch projects in PostHog. Each project signs out once after the update, so sign in again.

## 0.5.0

### Minor changes

- [6febaaf5f2e](https://github.com/PostHog/posthog/commit/6febaaf5f2e9c6e4b2627c0e8c3f7638e86ef734) Compare the page with a feature flag off and on, side by side, from the flags tool.

## 0.4.0

### Minor changes

- [804aa444ede](https://github.com/PostHog/posthog/commit/804aa444edea74001d07709ca21425cc773e95b8) Filter the heatmap and clickmap by feature flag variant, and search flags and variants. Not every account has it yet.

## 0.3.0

### Minor changes

- [4904c8a8819](https://github.com/PostHog/posthog/commit/4904c8a88199ea8e91647b5b0927467bbed310ee) Let the PostHog app check that the extension is installed, and open an authorized URL with the side panel from the app's toolbar page.

## 0.2.0

### Minor changes

- [13eb62eab34](https://github.com/PostHog/posthog/commit/13eb62eab341022c75b41925581258228debb7b8) List the project's authorized URLs when the toolbar can't run on the current page, and open them in a new tab. The toolbar now runs on the PostHog app when its URL is authorized.

## 0.1.0

- First release on the Chrome Web Store.
