# PostHog browser extension

What the code doesn't tell you. For how the parts work together, read "How it works" in [README.md](README.md#how-it-works).

## Commands

```sh
pnpm lint:fix         # fixes lint and format, run it before you commit
pnpm typecheck
pnpm test             # unit tests
pnpm lint:unused      # unused files, exports and dependencies
pnpm build && pnpm check:package
pnpm test:e2e:chrome  # or test:e2e:firefox, or test:e2e:safari on a Mac, or test:e2e for every browser
```

CI runs all of them.
A script that differs per browser follows the same pattern: the plain name runs every browser, and `:<browser>` runs one.

## Boundaries

- Every browser runs the same bundle. Only `scripts/manifest.mjs` differs.
- Write code for every browser first. When one needs its own, check it only with `isChrome`, `isFirefox` or `isSafari` from `src/browser/extensionApi.ts`, and say in a comment which limit of that browser asks for it.
- End-to-end steps that every browser takes are in `e2e/sharedSteps.mjs`. A browser's own file has only its driver and what no other browser needs.
- Only `src/browser` uses `chrome.*` or `browser.*`. Everything else goes through it. [lint: `no-restricted-globals`]
- Only the background script imports `src/background`, because it holds the sign-in tokens. Never send a token to the panel, the content script or the page. [lint: `no-restricted-imports`]
- The panel and the page's scripts don't import each other's code, and talk through `src/messaging`. The folder decides who may use a file: `panel/` is for the panel, `page/` is for the page's scripts, and both can use the rest of `src/tools`, `src/lib` and `src/messaging`. [lint: `no-restricted-imports`]
- Everything one tool needs is in `src/tools/<tool>`. `src/lib` holds only what isn't about one tool.
- The page can read and send everything that reaches `src/pageAgent.ts`. Treat its messages as untrusted.
- Load no code at runtime. The stores refuse it.
- Ask before you add a permission or a host to the manifest. Chrome turns the extension off for everyone until they accept a new one.
- The Firefox build must give the same files in any folder, because Mozilla rebuilds it from source. Put no path, time or random value in the output.
- `pnpm check:package` has a size budget and a list of known warnings. Fix the cause before you change either.

## Changesets

Add a file to `.sampo/changesets` when what users get changes. Tests, docs, CI and refactors need none.
Write it for users, because it becomes the release notes.

## Style

- Say "the extension" in the UI, docs and comments. "Toolbar" stays only where something outside this repo has that name, such as a PostHog setting or a saved event name. A comment there starts with "Toolbar naming exception:" and says who else uses the name.
- When a name without "toolbar" can't change either, such as a storage key, the comment starts with "Don't rename:" and says what breaks.
- A comment says why, in one or two short sentences. It describes the code as it is, not what changed.
- Use hyphens or a new sentence, not em dashes.
- Put a blank line between steps that do different things, also in tests. Keep lines that belong together next to each other.

  ```ts
  const session = await readSession(host)
  if (!session) {
    return null
  }

  const response = await callApi(session, request)
  await saveUsage(response)

  return response.body
  ```

  The linter adds the line after a multi-line block, such as an `if`. Between other statements it can't tell what belongs together, so that part is up to you. [lint: `padding-line-between-statements`]
