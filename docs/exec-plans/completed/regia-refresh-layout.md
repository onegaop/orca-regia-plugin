# Regia fork release

## Purpose / Scope / Constraints / Acceptance
Release a bounded dashboard refresh, preserve cached data and alerts, contain long names, and offer an Orca editor tab from the onegaop fork. Preserve existing capabilities and MIT/NOTICE. Validate without installing or approving.

## Current State / Progress / Next Action / Blockers
Implemented in iron/regia-refresh-layout from upstream main 0afc1e0. Desktop visual verification and actual use of the editor tab are pending because the fork was not installed on the user host.

## Discoveries / Failed Approaches
Upstream #7 reports about five seconds per paired CLI call. The serial round in 0.8.5 ties the panel heartbeat to those calls. Upstream main is still 0afc1e0. Reviewed the whole PR index and changed files for #1, #3, #4, #5, #6, #8 and #9, plus issues #2 and #7. None is a dedicated long-name overflow fix. #8 is a style review preview. #6 contains one applicable paired-list recovery commit and two Windows prerequisite commits from #4.

## Decision Log
Adapt the last-good roster and failed-read cooldown from #6 (wolverin0, f20fb085c). Keep the existing visible failure path and choice deduplication when reads are incomplete. Leave the Windows CLI chain, old paired integration, Linux path and mascot patches outside this release. Use a bounded pool and early snapshots for the slow-source refresh problem. Use a host custom editor/new-file pair for the separate tab. The installed Orca 1.4.319 provides the custom editor open option and the host bridge permits editor requests.

## Validation Evidence
35 tests passed at baseline. 38 tests passed after changes. A 16-bot fixture publishes core data inside one second during a real ten-second simulated query, recovers the 14 healthy item lists with at most three simultaneous calls, and backs off permanently failing queries. Another fixture retains cached bot IDs and roster time on failure and clears the warning on recovery. Layout checks cover CJK, unbroken Latin and graphemes, both SVG viewports, full titles, and connector markup. Orca plugin validate, inspect and check passed. The custom editor resolves the shared HTML entry and its five files. GUI width/zoom and the live editor tab are pending user/desktop acceptance.

## Outcomes & Retrospective
A bounded round avoids treating an overloaded refresh like a lost connection. CLI and host permissions are unchanged. The release uses the onegaop source namespace and an explicit version tag.
