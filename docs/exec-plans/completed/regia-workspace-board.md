# Regia workspace board

## Purpose / Scope / Constraints / Acceptance

Open the full read-only Regia board from the status bar in the focused Orca workspace. Reuse the tab in that workspace and reopen it after closure. Keep the listener on loopback and keep credentials out of browser persistence, CLI arguments, CLI output and plugin logs. Exercise placement, focus, failure and lifecycle with local checks. Desktop acceptance belongs to the coordinator's isolated Orca profile.

## Current State / Progress / Next Action / Blockers

The desktop rerun passed on three fresh isolated Orca 1.4.320 profiles using candidate `a6354bd`. That accepted runtime is the basis of the fork's `v0.8.9` release.

## Discoveries / Failed Approaches

In Orca 1.4.320, CLI `--worktree active` resolves the caller's directory. The plugin's `workspace.readContext` returns the window's focused workspace ID. Orca saves browser URLs from its tab model, including a launch URL before the page can run `history.replaceState`. The status bar schema requires a contributed command, which Orca also exposes in its palette.

The plugin records its managed page ID and public URL in worker memory. A click after idle expiry can reconnect that specific tab, using the old URL as a guard. A worker restart loses that mapping. The click then opens a new tab, and the disconnected old tab can be closed.

Orca's `browserTabCreate` keeps the page ID even when registration times out or the first navigation fails. `browserTabSwitch` only waits for first load if the catalog marks the page unloaded, and a registered guest can still be between documents. The URL guard checks both the live committed URL and any pending main-frame URL. For an early guest this can produce `browser_expected_url_mismatch` with an empty actual URL. The eval target can also wait eight seconds for guest registration, longer than Regia's previous five-second subprocess timeout. The prior log discarded the structured CLI error and cannot tell which of these occurred. The successful run's harness used an already-active page ID as its reuse criterion and could close the tab before the second authorization finished. The reason for the fresh-profile timeout is unconfirmed.

## Decision Log

Resolve an explicit workspace selector through the host API. The page generates a high-entropy secret in module memory. Through the URL-guarded `eval` command, the worker reads only its SHA-256 digest and uses it to verify later Authorization headers. The tab URL carries a public instance ID for tab matching. Use the existing local CLI runner and Orca's own failure toast.

Preserve Orca's nonzero JSON failure envelope inside the worker. Read the digest after document readiness and recheck the exact Regia URL before importing code. Allow up to nine seconds per authorization attempt and one retry inside a 26-second worker-side budget for an uncommitted blank guest, a guest replacement, or a timeout. For `browser_tab_not_found`, retry only when a fresh workspace tab list still shows the same page and URL. Keep tab creation to one call. Log only fixed stages and reasons with authorization attempt count and elapsed milliseconds. A returned digest, URL, raw CLI message or error data stays out of plugin logs.

## Validation Evidence

The installed CLI's bundled `plugin test` reported 41 baseline passes at `ed77df3` and 44 passes with the change. The tests check workspace and folder scoping, repeated clicks, closed tabs, idle expiry, unauthenticated and cross-origin requests, credential rotation, bounded failure logs, and worker shutdown. `plugin validate`, `plugin inspect`, `plugin check`, production TypeScript, and `git diff --check` passed. Full-project TypeScript reported the same 35 test diagnostics as the baseline.

The installed Orca 1.4.320 binary (`5b619c2f33b1`) ran against an isolated temporary profile and a synthetic Unix-socket runtime. Its RPC sequence was `tabList → tabCreate → status.get → eval` on first open and `tabList → tabSwitch → status.get → eval` on reuse. After idle expiry it called `tabSwitch` and URL-guarded `goto` on the existing page before `eval`. After the page closed it called `tabCreate` again. The real `panel/board.js` ran with simulated DOM globals and Web Crypto. Its in-memory bearer read the loopback snapshot, and the CLI digest returned HTTP 401 when submitted as a bearer. This check used no desktop window or production runtime.

Terra's isolated desktop evidence on `47fd0b3` showed a full embedded dashboard after 2.778 seconds, same-page reuse, and a new page after closure in 2.426 seconds. The screenshot is `/private/tmp/regia-e2e-check-1130/dashboard.png`. The separate fresh-profile timeout and unclassified authorization log are the reason for the follow-up.

For the follow-up, 47 plugin tests, `plugin check`, production TypeScript and `git diff --check` passed. The real Orca CLI against an isolated socket returned a nonzero exit with a structured blank-URL guard error. Under that injected response, `47fd0b3` stopped after the first eval, and the updated worker completed one guarded retry on the same workspace, page and URL. The in-memory bearer read the snapshot, and sending its digest could not. The fixture reproduced the candidate boundary, not the earlier desktop timeout.

### Isolated desktop acceptance

Use Orca 1.4.320 with its E2E disposable home and fresh application profile, or a disposable macOS login or VM with a fresh profile. Match the CLI's `ORCA_USER_DATA_PATH` to the test app and use `--environment local`. Confirm the test profile owns the runtime before dev-loading the plugin and approving its fingerprint. Use synthetic workspaces.

1. Click **Regia** at the bottom of the first workspace. Confirm that a built-in browser tab shows the full Regia layout and that the system browser and right sidebar do not open. Check Overview, Queue, Office, and **Refresh view**. Queue options should be readable text.
2. Select another tab in that workspace and click **Regia** twice. Confirm the same browser page ID in `orca tab list --worktree <selector> --json`. Repeat from the second workspace and verify a different page ID. Close the first workspace's Regia tab and confirm that clicking again creates exactly one new tab there.
3. Reload the tab and click **Regia** to reconnect it. Hide all Regia tabs for five minutes and click again to verify the tab reconnects. Check that browser tab URLs and their restored metadata contain only the loopback origin and the public `regia` ID. An unauthenticated GET to `/snapshot` on that origin should return HTTP 401.
4. In the test profile, set the Regia CLI executable to a nonexistent path and click **Regia**. Confirm Orca shows a failure toast and the plugin log identifies the `list` stage without including the executable path or raw CLI output. Restore the setting and verify the same board opens again. End by unloading the development plugin in that profile.

For the authorization rerun, give the first click up to 30 seconds and record the first rendered check, logical tab presence and sanitized plugin log. Let the repeat-click command settle before closing that tab. A final failure record now identifies `create` versus `authorize`, its reason and, for authorization, the attempt count and elapsed time. This distinguishes a slow creation, a guest without a committed URL, a closed or remounted tab, an unexpected origin, and a subprocess timeout without collecting the URL or page contents.

Three fresh profiles in packaged Orca 1.4.320 passed the click-through with `a6354bd`. Full first renders were 2.790, 2.789, and 2.790 seconds. After focusing a different browser tab, Regia focused the same page without adding a duplicate. Closing it and clicking again produced a new page in 2.430, 2.423, and 2.442 seconds. Refresh view completed its snapshot request with HTTP 304 for the unchanged data. There were no plugin errors in these rounds. The test confirmed the isolated app and CLI owned the same runtime, then unloaded the plugin and stopped the test app each time. An earlier run of the test driver stopped on a terminal label after the first render. The completed runs switched focus with a synthetic browser tab instead. Evidence is in `/private/tmp/regia-e2e-check-1130/dashboard-a6354-{2,3,4}.png`.

Additional workspace scoping, authorization denial, idle expiry and worker shutdown were checked in the automated suites. They were outside the repeat desktop click-through. The coordinator reran all 47 plugin tests successfully.

### Plugin release

The release commit adds the `0.8.9` manifest version, changelog and acceptance record to `a6354bd9206565df777f196b2b1e4b2075cab8dc`. The authorized destination is the public fork `onegaop/orca-regia-plugin` (repository ID `1477614484`). The `main` branch and `v0.8.9` tag should resolve to the same release commit. Release verification includes the Orca plugin checks and a fresh Git fetch of the public tag to read its manifest.

## Outcomes & Retrospective

The status bar uses Orca's browser surface and adds no plugin capability. The first open, focus, close and reopen, and refresh passed repeatedly in the isolated desktop. The earlier one-off timeout did not recur in the three completed runs and its specific cause remains unconfirmed. A tab persisted across a worker restart may still show its previous disconnected listener. A fresh click opens the new dashboard. The release covers the plugin source and tag only.
