# Regia workspace board

## Purpose / Scope / Constraints / Acceptance

Open the full read-only Regia board from the status bar in the focused Orca workspace. Reuse the tab in that workspace and reopen it after closure. Keep the listener on loopback and keep credentials out of browser persistence, CLI arguments, CLI output and plugin logs. Exercise placement, focus, failure and lifecycle with local checks. Desktop acceptance belongs to the coordinator's isolated Orca profile.

## Current State / Progress / Next Action / Blockers

The worker opens, focuses and reauthorizes Regia through the local Orca CLI. Automated checks and an isolated Unix-socket CLI run are available. Desktop acceptance remains with the coordinator's Terra worker.

## Discoveries / Failed Approaches

In Orca 1.4.320, CLI `--worktree active` resolves the caller's directory. The plugin's `workspace.readContext` returns the window's focused workspace ID. Orca saves browser URLs from its tab model, including a launch URL before the page can run `history.replaceState`. The status bar schema requires a contributed command, which Orca also exposes in its palette.

The plugin records its managed page ID and public URL in worker memory. A click after idle expiry can reconnect that specific tab, using the old URL as a guard. A worker restart loses that mapping. The click then opens a new tab, and the disconnected old tab can be closed.

## Decision Log

Resolve an explicit workspace selector through the host API. The page generates a high-entropy secret in module memory. Through the URL-guarded `eval` command, the worker reads only its SHA-256 digest and uses it to verify later Authorization headers. The tab URL carries a public instance ID for tab matching. Use the existing local CLI runner and Orca's own failure toast.

## Validation Evidence

The installed CLI's bundled `plugin test` reported 41 baseline passes at `ed77df3` and 44 passes with the change. The tests check workspace and folder scoping, repeated clicks, closed tabs, idle expiry, unauthenticated and cross-origin requests, credential rotation, bounded failure logs, and worker shutdown. `plugin validate`, `plugin inspect`, `plugin check`, production TypeScript, and `git diff --check` passed. Full-project TypeScript reported the same 35 test diagnostics as the baseline.

The installed Orca 1.4.320 binary (`5b619c2f33b1`) ran against an isolated temporary profile and a synthetic Unix-socket runtime. Its RPC sequence was `tabList → tabCreate → status.get → eval` on first open and `tabList → tabSwitch → status.get → eval` on reuse. After idle expiry it called `tabSwitch` and URL-guarded `goto` on the existing page before `eval`. After the page closed it called `tabCreate` again. The real `panel/board.js` ran with simulated DOM globals and Web Crypto. Its in-memory bearer read the loopback snapshot, and the CLI digest returned HTTP 401 when submitted as a bearer. This check used no desktop window or production runtime.

### Isolated desktop acceptance

Use Orca 1.4.320 in a disposable macOS user or VM with two synthetic workspaces and a fresh application profile. Set the same temporary path for the app's `--user-data-dir` and for the CLI's `ORCA_USER_DATA_PATH`, then use `--environment local` with the CLI. Confirm the temporary profile owns the runtime and use only that profile to dev-load the branch and approve its fingerprint.

1. Click **Regia** at the bottom of the first workspace. Confirm that a built-in browser tab shows the full Regia layout and that the system browser and right sidebar do not open. Check Overview, Queue, Office, and **Refresh view**. Queue options should be readable text.
2. Select another tab in that workspace and click **Regia** twice. Confirm the same browser page ID in `orca tab list --worktree <selector> --json`. Repeat from the second workspace and verify a different page ID. Close the first workspace's Regia tab and confirm that clicking again creates exactly one new tab there.
3. Reload the tab and click **Regia** to reconnect it. Hide all Regia tabs for five minutes and click again to verify the tab reconnects. Check that browser tab URLs and their restored metadata contain only the loopback origin and the public `regia` ID. An unauthenticated GET to `/snapshot` on that origin should return HTTP 401.
4. In the test profile, set the Regia CLI executable to a nonexistent path and click **Regia**. Confirm Orca shows a failure toast and the plugin log identifies the `list` stage without including the executable path or raw CLI output. Restore the setting and verify the same board opens again. End by unloading the development plugin in that profile.

## Outcomes & Retrospective

The status bar uses the browser surface already provided by Orca and adds no plugin capability. The credential-free browser URL also supports guarded tab recovery. Desktop click-through remains pending.
