<h1 align="center">
  <a href="https://posthog.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://brand.posthog.com/logo/posthog-logo-white.svg">
      <img src="https://brand.posthog.com/logo/posthog-logo.svg" alt="PostHog" width="320">
    </picture>
  </a>
  <br>
  Browser extension
</h1>

<p align="center">
  Use PostHog in a side panel next to your website, without adding anything to the page.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/posthog/khajokjedaapggnioajbdaoaaedaaoeg"><img src="https://img.shields.io/badge/Chrome-Install-F54E00?style=for-the-badge" alt="Install from the Chrome Web Store"></a>
  <img src="https://img.shields.io/badge/Firefox-Coming_soon-6B7280?style=for-the-badge" alt="Firefox: coming soon">
  <img src="https://img.shields.io/badge/Safari-Coming_soon-6B7280?style=for-the-badge" alt="Safari: coming soon">
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/posthog/khajokjedaapggnioajbdaoaaedaaoeg">
    <img src="store-listing/screenshot-5-heatmaps.png" alt="A website with a heatmap of its clicks, next to the PostHog side panel with the heatmap settings" width="800">
  </a>
</p>

## What you can do

- **Inspect elements**, and create actions from them
- **See heatmaps**, clickmaps and scroll depth on the page
- **Override feature flags** for yourself, and compare the page with a flag off and on
- **Build web experiments** without code
- **Watch events and web vitals** as the page sends them

<table align="center">
  <tr>
    <td><img src="store-listing/screenshot-4-inspect.png" alt="The side panel shows the selector, clicks and actions of a selected button"></td>
    <td><img src="store-listing/screenshot-2-feature-flags.png" alt="The side panel overrides feature flags on the page"></td>
    <td><img src="store-listing/screenshot-3-events.png" alt="The side panel lists the events the page sends"></td>
  </tr>
</table>

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/posthog/khajokjedaapggnioajbdaoaaedaaoeg). It needs Chrome 116 or later.
Versions for the Firefox (Mozilla) and Safari stores are coming soon.

## Develop

You need the Node version in `.nvmrc` and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev               # rebuild dist/chrome, dist/firefox and dist/safari on change
pnpm build             # production build, and the zip for each store
pnpm typecheck
pnpm lint
pnpm lint:fix          # fix lint and format
pnpm test              # unit tests
pnpm test:e2e          # the built extension in every browser, against a local mock of PostHog
pnpm test:e2e:chrome   # only in Chromium
pnpm test:e2e:firefox  # only in Firefox
pnpm test:e2e:safari   # only in Safari's engine, on macOS
```

`pnpm test:e2e:chrome` needs Playwright's Chromium: `pnpm exec playwright install --no-shell chromium`.
To use another Chromium or Chrome for Testing, set `CHROMIUM_PATH` to its executable.
`pnpm test:e2e:firefox` uses the Firefox on your computer, or downloads one. To use another version, set `FIREFOX_VERSION`, for example to `140.0`.
`pnpm test:e2e:safari` needs Apple's command line tools and macOS 15.4 or later, and skips itself on other systems.
It runs the extension in WebKit, the engine of Safari, in a small app of its own (`e2e/safari/host.swift`), because no command can load an extension into Safari itself. It doesn't touch your Safari, and it can't test Safari's own windows and prompts.

`pnpm install` adds a pre-commit hook that fixes lint and format in the files you commit.
CI also runs `pnpm lint:unused` for unused code, and `pnpm check:package` for the packages in `dist`.

The tests replace `dist` with a build for the mock, so run `pnpm build` again afterwards.

To load a build in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select `dist/chrome`, or the unzipped `posthog-extension` artifact of a pull request's CI run.
3. Pin the extension, then click its button to open the side panel.

After a rebuild, click the reload icon on the extension card, then close and open the side panel.

To load a build in Firefox 140 or later:

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `dist/firefox/manifest.json`, or the same file in the unzipped `posthog-extension-firefox` artifact.
3. Click the extension's button to open the sidebar.

Firefox removes a temporary add-on when it quits.

To load a build in Safari 18.4 or later:

1. In Safari's settings, open **Advanced** and turn on **Show features for web developers**.
2. Open **Developer**, click **Add Temporary Extension…** and select `dist/safari`, or the unzipped `posthog-extension-safari` artifact.
3. Click the extension's button to open the panel in a window. Click **Allow access**, then **Connect**, and choose the project of your website.

Safari removes a temporary extension after 24 hours, or when it quits.

### Build the Firefox package from source

These steps give the same files as the package on addons.mozilla.org, whatever folder the source is in.
You need Linux or macOS, and the Node version in `.nvmrc`. No other tool is needed.

```sh
npm install --global pnpm@12.27.0
pnpm install --frozen-lockfile
pnpm build
```

The result is `dist/firefox`, and the same files in `dist/posthog-extension-firefox-<version>.zip`.
[esbuild](https://esbuild.github.io) bundles and minifies the code in `src` with the packages in `pnpm-lock.yaml`. Nothing loads code at runtime.

### Sign in with an unpacked build

In Firefox the add-on ID is in the manifest, so every build can sign in.

Safari has no redirect URL for extensions, so PostHog sends the sign-in back to a page on posthog.com, and the extension reads the answer from the tab's URL.
The default is `https://posthog.com/oauth/browser-extension/callback`.
Set `EXTENSION_SAFARI_REDIRECT_URI` when you build to use another page.

In Chrome, PostHog sends the sign-in back to `https://<extension ID>.chromiumapp.org/`, and accepts only the ID from the Chrome Web Store.
The build puts the store item's public key in `dist/chrome/manifest.json`, so an unpacked build gets that ID and can sign in.
Chrome treats it as the same extension as the one from the store, so remove the store version first, or use another Chrome profile.

## How it works

All browsers run the same files. Only the manifest differs, and `scripts/manifest.mjs` holds all three.
Firefox shows the side panel as its sidebar, and runs the background worker as an event page.
Safari runs an event page too. It has no side panel, so there the panel is a window that follows the tabs of the window you opened it from.

| Part              | Entry point         | Job                                                                       |
| ----------------- | ------------------- | ------------------------------------------------------------------------- |
| Side panel        | `src/panel.tsx`     | Shows the controls of every tool                                          |
| Content script    | `src/content.tsx`   | Runs the tools on the page, and draws their overlays in a shadow root     |
| Page agent        | `src/pageAgent.ts`  | Runs in the page's own world, where it can call the page's `posthog-js`   |
| Background worker | `src/background.ts` | Signs in, keeps the OAuth tokens, and sends the API requests of the tools |

The rest of `src` follows the same parts:

| Folder             | Holds                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `src/tools/<tool>` | One tool. `panel/` has its controls, `page/` what it does on the page, and the files next to them are for both |
| `src/panel`        | The side panel around the tools: sign-in, settings, the list of tools and the connection to the page           |
| `src/page`         | What starts, stops and connects the tools on the page                                                          |
| `src/background`   | The sign-in, the tokens and the API requests                                                                   |
| `src/messaging`    | The messages between the parts                                                                                 |
| `src/browser`      | Everything that calls `chrome.*` or `browser.*`                                                                |
| `src/lib`          | What isn't about one tool, such as the API client and small helpers                                            |

```mermaid
flowchart LR
    panel[Side panel] -- "sign in, sign out" --> worker[Background worker]
    panel -- commands --> content[Content script]
    content -- state --> panel
    content -- "API request, without a token" --> worker
    worker -- bearer token --> api[PostHog API]
    content -- overlays --> page[(Page)]
    content -- window.postMessage --- agent[Page agent]
    agent -- posthog-js --> page
```

- **Sign-in.** The panel starts with **Connect**, which opens PostHog's consent screen with `chrome.identity`. It uses OAuth with PKCE, and opens only after a click. Safari has no `identity` API, so there it is a normal window that the extension watches for the redirect. The background page can stop in the meantime, so the running sign-in is in `storage.session`. The person picks the project there.
  A session covers exactly one project on one PostHog host. **Connect another project** adds one, and switching back to a connected project takes no new sign-in.
- **Checks before the tools.** The background worker asks PostHog about the current project in one request, `GET /api/projects/<id>/extension/context/`, with the session's token.
  It answers with the project, its authorized URLs, and what its plan includes. PostHog answers 404 when its version is too old for the extension, and the panel says so.
  The extension never uses your PostHog login cookie.
- **Tokens.** Only the background worker reads tokens, and it sends them only to the PostHog host that issued them.
  They and the PostHog host are in the extension's own IndexedDB, which websites and content scripts can't open.
  The panel learns which projects are connected. The content script sends the worker a method, a path and a body.
  The worker answers only the tab the panel connected, on the site it connected it for, and only for the endpoints in `src/background/pageApi.ts`.
  Add an endpoint there when a tool needs a new one.
- **Refresh.** The worker refreshes a token shortly before it expires, or after a 401. Requests that need a new token at the same time share one refresh.
  When PostHog refuses the new token too, the worker deletes the session and the panel asks you to connect again.
- **State.** Each tool's state is one memoized slice. The page posts only the slices that changed, at most every 100 ms, so a panel component re-renders only for its own tool.
- **posthog-js.** The content script can't reach the page's `window.posthog`, so the panel injects `page-agent.js` into the page's world with the content script.
  The content script asks the page agent for the page's posthog-js settings when the page tools start, and stands in for posthog-js with them.
  When a page loads posthog-js later, the page agent reports it, and the page tools start again with it.
  For flag overrides the page agent calls posthog-js and reports the flag state back. A change it doesn't answer fails after 5 seconds.
  The page agent also forwards each event posthog-js captures, for the event debugger and the web vitals of the page load, and reads the debug info.
- **Event debugger.** The debugger starts the first time the user opens it. The page keeps up to 5,000 events.
  While the debugger is open, its slice carries the newest 200 rows the filters show, and the properties of the open event.
  The page agent sends the payload of `$snapshot` events only while the debugger shows them.
  **Export** downloads every filtered event from the page.
- **Forms.** The panel edits its own copy of the action and experiment forms, so typing doesn't wait for the page, and sends the form after a short pause.
  It sends a pending edit right away before any command that changes the form on the page, and takes the page's copy only when the page changed the form itself, for example when the user picks an element.
  The page counts the matches of the selectors the panel shows, and counts again when the page changes.
- **Experiments.** The page previews the open variant by changing its own DOM, and puts back the original HTML when the user closes the variant, leaves the experiment, saves it, or closes the tool, and when the page tools stop.
  An experiment selector must match in the document itself, because posthog-js applies web experiments with `document.querySelectorAll`, which doesn't look inside shadow roots.
- **Flag comparison.** The page captures itself with the flag off, then on or with each variant, and puts the overrides back.
  It sends the captures to the panel as JPEG data URLs in their own message, and refuses other flag changes until the comparison ends, since a second panel on the tab could send one.
  If the page unloads mid-comparison, the page agent puts the overrides back from the page's world, unless something else changed them during the comparison.
- **Injection.** The panel injects the content script on first use. The script leaves an ID of the document in its own world, so the panel doesn't inject it twice.
- **Navigation.** When a single-page app changes the URL, the port stays open and the page tools follow the new URL.
  A new document closes the port, unless the browser keeps the old one to go back to, so the panel also compares the ID of the document. The panel then connects again and turns the mode the user picked back on.
  The page tools stop 30 seconds after the last panel disconnects, so a quick reopen keeps their data.

## Permissions

| Permission                  | Why                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `http://*/*`, `https://*/*` | The side panel reads the URL of the active tab and runs scripts in it when you switch tabs. The same grant calls the PostHog API, on Cloud and on a self-hosted host. |
| `identity` (not Safari)     | Opens PostHog's sign-in window and receives its answer.                                                                                                               |
| `scripting`                 | Injects the content script and the page agent.                                                                                                                        |
| `storage`                   | Saves which project each tab uses, and a running sign-in in Safari, until the browser closes.                                                                         |
| `sidePanel` (Chrome)        | Shows the side panel.                                                                                                                                                 |

The manifest also lists `content.css` and its fonts in `web_accessible_resources`, because the content script links them into its shadow root on the page.

Every browser lets you take site access back from an extension.
Safari starts without any. When access is missing, the panel asks for it in two steps: the PostHog host, and then only the project's authorized URLs. In Safari the first step includes posthog.com, where the sign-in ends.
A match pattern has no port and takes a wildcard only for a whole subdomain, so the access can cover a little more than the authorized URL. `src/browser/siteAccess.ts` has the rules.
When only a pattern for other people's websites would cover an authorized URL, such as `https://*example.com`, the panel leaves it out and asks for the exact address.
The browser hides the URL of every other site from the extension.
In Safari, a website's content security policy also applies to the images of an extension. A policy whose `img-src` leaves out `data:` blocks the tools that take a picture of the page: saved heatmaps, flag comparisons and event screenshots.
When it can't reach the site, the panel asks you to reload the page and try again.

## Data collection

Firefox shows what the extension sends when you install it, from `data_collection_permissions` in `scripts/manifest.mjs`.
The Chrome Web Store asks for the same facts in the item's privacy tab, and App Store Connect in **App Privacy**.
Update them all when the extension starts to send new data.

| Category                                                                | What the extension sends                                                                                                                       | Where                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Authentication information (`authenticationInfo`)                       | The OAuth code, PKCE verifier and access and refresh tokens of the sign-in.                                                                    | Your PostHog host         |
| Web history (`browsingActivity`)                                        | The active tab's URL, when the tools load heatmap and web vitals data for the page.                                                            | Your PostHog host         |
| Website content (`websiteContent`)                                      | Element selectors and text in a saved action, variant HTML in a saved experiment, and page screenshots in a saved heatmap or event screenshot. | Your PostHog host         |
| User activity (`technicalAndInteraction`, which Firefox makes optional) | Usage events from the panel, such as the tools you open, with your PostHog distinct ID.                                                        | PostHog's usage analytics |

In Firefox, the extension sends nothing to PostHog's usage analytics until you allow it. The tools work without it.
Change your choice in `about:addons`, under the extension's permissions. The panel follows it right away.
Safari has no such permission, so there the panel asks once itself. It sends nothing before you agree, and **Share usage data** in the panel's settings changes your answer.
The text of that question is in `src/panel/usageDataCopy.ts`.

The content script never sends usage events or logs.

## Check the flows by hand

Use a site in the project's authorized URLs.

1. Open the panel on the site and click **Connect**. A sign-in window opens. Pick the project of the site and authorize it. The window closes and the tools appear.
2. Click the Inspect icon and hover an element. The panel shows its selector and actions. Click the element to keep it selected.
3. Click **Heatmap**. Check the clickmap counts, the heatmap canvas, the scroll depth type, **Filter to area**, **Load all**, and **Save to PostHog**.
4. Reload the page. The heatmap comes back.
5. In Inspect, select an element and click **Create action from this element**. Name the action, check the match count, and save it.
6. Click **Actions**, open an action, add an element with **Select Element**, and save.
7. Click **Flags**. Turn a flag on, pick a variant, save a payload, and turn a multivariate flag off. The page reacts to each change. Click **Clear overrides**.
8. Click the camera on a flag that changes the page. The panel shows the page before and after, and the overrides and payloads are the same as before. Compare a multivariate flag and switch variants. Reload the page during a comparison: the flag doesn't stay overridden. Compare on a page with an image from another site that doesn't send CORS headers: the comparison shows, without that image.
9. Open a page that doesn't load posthog-js as `window.posthog`. **Flags** says that it can't override flags there.
10. Switch to a tab with another site, then back. The panel shows the state of each tab.
11. In the panel's settings, click **Connect another project** and pick one. The panel shows it. Switch back to the first project: no sign-in window opens.
12. Click **Events** and use the page. The events stream in. Open one, search, pause and resume, and export them.
13. Click **Web vitals**. The project's P90 metrics show, and the page load's metrics fill in as posthog-js reports them.
14. Click **More**. Check the debug info, open the current session recording, turn on **Hide PII on this page**, and add a screenshot to an event.
15. Click **Experiments** and open an experiment. Open a variant: the page shows it. Edit its HTML: the page changes as you type. Close the variant, then go back: the page shows its original state.
16. Create an experiment, pick an element for a transformation with **Select element**, edit it, and save it. Open a page whose snippet sets `disable_web_experiments`: **Experiments** shows a warning.
17. Switch the browser to dark mode. The panel follows it.
18. Open a new tab, or a site that isn't an authorized URL. The panel lists the project's authorized URLs. Click one: it opens in a new tab, and the panel stays open on it.
19. Open the PostHog app. The panel asks you to open your website, not to add the PostHog app to the authorized URLs.

## Releases

[Sampo](https://github.com/bruits/sampo) changesets drive the version in `package.json` and the changelog.
When a pull request changes what the extension does, add a changeset to it:

```sh
sampo add --package npm/@posthog/extension --bump patch --message "Describe the change for the changelog"
```

Use `minor` or `major` instead of `patch` when it fits, and commit the new file in `.sampo/changesets/`. Install the CLI with `cargo install sampo --locked`.

After the pull request merges, the Release workflow (`.github/workflows/release.yml`):

1. Posts in the approvals channel on Slack, and waits for a reviewer of the `Release extension` environment to approve the run.
2. Checks that the last version is live in every store, and stops before it changes anything when it isn't. Re-run the failed job once the version is live.
3. Commits the version bump to `main` with the release app. The commit adds the changesets to the changelog and deletes them.
4. Builds the extension from that commit and checks that the manifest has the new version.
5. Submits that build to the Chrome Web Store and, once `PUBLISH_TO_FIREFOX` is on, to addons.mozilla.org at the same time. Each store publishes it when its own review passes, so one can be live before the other.
6. Once `PUBLISH_TO_SAFARI` is on, puts the Safari build in a Mac app, uploads it to App Store Connect and submits it for review. The App Store's release notes are the changelog entry, without the lines that name another browser. Apple releases the version when it approves it.
7. Creates the `vX.Y.Z` GitHub release with the Chrome zip.

Never edit the version or the changelog by hand.
To retry a failed release, re-run its failed jobs, or run the workflow from `main` with the version bump commit.
A retry is safe at any point: it skips a store that already has the version, and continues where the failed run stopped.
Check `skip_upload` only when the Chrome job fails because it can't upload a version that the store already has.

When Apple rejects a version, somebody has to answer in App Store Connect, because the workflow doesn't submit the same version twice.
When a store rejects a version, or never got it, the version never goes live there. Set the repository variable `NEVER_LIVE_VERSION` to the store and the version, so the next release can go out: `chrome:0.7.0`, `firefox:0.7.0` or `safari:0.7.0`, or several with spaces between them.
The check still waits for the other stores, and the variable has no effect on later versions.

### Set up releases

A person has to set these up in the repository once.

- **Repository settings:** require a pull request, one approval and the CI checks on `main`. Add the release app to the bypass list of that ruleset, because it commits to `main` without a pull request.
- **`Release extension` environment:** add required reviewers. The workflow refuses to release while it has none.
- **`chrome-web-store` environment:** limit it to the `main` branch, and add these variables:

| Variable                                      | Value                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `CHROME_WEB_STORE_PUBLISHER_ID`               | The ID in **Publisher > Settings** of the Chrome Web Store developer dashboard       |
| `CHROME_WEB_STORE_ITEM_ID`                    | The extension's ID, in its store URL                                                 |
| `CHROME_WEB_STORE_SERVICE_ACCOUNT`            | The email of a Google Cloud service account                                          |
| `CHROME_WEB_STORE_WORKLOAD_IDENTITY_PROVIDER` | The workload identity provider that lets this repository act as that service account |

The service account needs no Google Cloud roles. Add its email in the **Account** section of the developer dashboard, which lets it manage the publisher's items.
The Chrome Web Store API must be on in its Google Cloud project.
The workload identity provider trusts GitHub's OIDC tokens, and should accept only this repository in the `chrome-web-store` environment.
Grant that principal `roles/iam.workloadIdentityUser` on the service account.

- **`firefox-add-ons` environment:** limit it to the `main` branch, and add these secrets from [the add-on API keys page](https://addons.mozilla.org/en-US/developers/addon/api/key/), which belong to an author of the add-on:

| Secret           | Value          |
| ---------------- | -------------- |
| `AMO_JWT_ISSUER` | The JWT issuer |
| `AMO_JWT_SECRET` | The JWT secret |

- **First Firefox version:** a person submits it, because Mozilla asks for the listing and the license then.
  Take the Firefox zip and the source zip from the artifact of a release run, and submit them [as a new add-on](https://addons.mozilla.org/en-US/developers/addon/submit/distribution) on this site.
  The add-on ID in `scripts/manifest.mjs` can't change after that.
  Then set the repository variable `PUBLISH_TO_FIREFOX` to `true`, so later releases go there too.
  If you submitted an older version than the one in `package.json`, Mozilla never gets that one, so also set `NEVER_LIVE_VERSION` to `firefox:` and the version in `package.json`.
- **`safari-app-store` environment:** limit it to the `main` branch, and add these secrets from **Users and Access > Integrations > App Store Connect API** in [App Store Connect](https://appstoreconnect.apple.com/access/integrations/api):

| Secret                          | Value                                                          |
| ------------------------------- | -------------------------------------------------------------- |
| `APP_STORE_CONNECT_ISSUER_ID`   | The issuer ID above the list of keys                           |
| `APP_STORE_CONNECT_KEY_ID`      | The ID of the key                                              |
| `APP_STORE_CONNECT_PRIVATE_KEY` | The whole `.p8` file, which App Store Connect offers only once |

Make it a team key with the **Admin** role. Apple signs the app with [certificates it keeps itself](https://developer.apple.com/help/account/certificates/cloud-managed-certificates/), and only that [role](https://developer.apple.com/help/account/access/roles/) includes access to them. Other roles need an extra permission that a key can't have.

- **First Safari version:** a person creates the app in App Store Connect and uploads the first version from Xcode.
  `node scripts/package-safari.mjs dist/safari <folder> <build number>` makes the Mac app after `pnpm build`, and `open <folder>/PostHog.xcarchive` shows it in Xcode, where **Distribute App** uploads it.
  The build also registers the app with macOS, so Safari lists one more PostHog extension, which you can't uninstall there. To undo it, unregister the app and delete the build products:

  ```sh
  find <folder>/derived -name PostHog.app -exec /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u {} \;
  rm -rf <folder>/derived
  ```

  When Apple has approved that version, set the repository variable `PUBLISH_TO_SAFARI` to `true`. Before that, the next release would wait for it.
  If `package.json` has a later version by then, the App Store for Safari never gets that one, so also set `NEVER_LIVE_VERSION` to `safari:` and that version.
  A release's build number is the number and the attempt of its workflow run, such as `14.1`. Give a later upload by hand a higher number than the last one, but lower than the next run's, because Apple refuses a lower number.

- **Release app:** create a GitHub App named `Releaser (extension)`, as PostHog's [GitHub Apps guide](https://posthog.com/handbook/engineering/security/github-apps) describes.
  It needs only **Contents: Read and write**, and access to only this repository.
  Its workload federation policy accepts `release.yml` on `main`, for `push` events, in the `Release extension` environment. The app needs no private key.
- **Variables and secrets for the release app and Slack:**

| Name                                          | Kind     | Where                           |
| --------------------------------------------- | -------- | ------------------------------- |
| `GH_APP_POSTHOG_EXTENSION_RELEASER_CLIENT_ID` | Variable | `Release extension` environment |
| `SLACK_APPROVALS_CLIENT_LIBRARIES_CHANNEL_ID` | Variable | Repository or organization      |
| `GROUP_CLIENT_LIBRARIES_SLACK_GROUP_ID`       | Variable | Repository or organization      |
| `SLACK_CLIENT_LIBRARIES_BOT_TOKEN`            | Secret   | Repository or organization      |
| `POSTHOG_PROJECT_API_KEY`                     | Secret   | Repository or organization      |

### Store listing

`store-listing/` holds the images of the Chrome Web Store listing. Upload changes to the store item by hand, because the release workflow doesn't.

`pnpm store-listing` draws them again. Run it after `pnpm build` when the panel changes.
It runs the built extension on the live example site [twig.com](https://www.twig.com) and takes a picture of each tool, so the images show the real panel.
Every PostHog address resolves to a local mock during the run, so nothing reaches a real project.
The data comes from `store-listing/generate/data.mjs`. Keep it made up, because the images are public.

## License

[MIT](LICENSE)
