# Regia standalone board

## Purpose / Scope / Constraints / Acceptance

Open the existing Regia views in the local default browser from the Orca status bar. Remove the editor entry and keep the right sidebar clear. The service starts on explicit click, listens only on loopback, and serves authenticated read-only snapshots. No plugin approval or installation during development.

## Current State / Progress / Next Action / Blockers

Implemented the status-bar command, loopback listener and browser client from 0.8.7. Editor and new-file contributions are removed. Native click-through on the user installation is pending the user’s update.

## Discoveries / Failed Approaches

The plugin API provides a clickable status-bar command but no native board slot. The trusted worker loads from the installed source path and can read the bundled dashboard assets from that location.

## Decision Log

Reuse the dashboard views and worker data. Start only on command invocation. Require a per-run token for data, store it in browser session storage, and close the listener on idle or deactivation. Keep browser controls read-only and avoid rerunning CLI reads for page polling or manual snapshot reloads.

## Validation Evidence

The worker command and HTTP integration tests cover authenticated reading, denied unauthenticated and cross-origin requests, rejected non-GET methods, fixed asset paths, unchanged-data ETags, idle expiry and worker shutdown. Terra confirmed wide-browser rendering with synthetic data, long-name containment, Queue navigation with text-only options, and a refresh without disconnection. Orca plugin validate, inspect and check, the worker TypeScript check, and the plugin test suite serve as release gates.

## Outcomes & Retrospective

The browser surface frees the dashboard from Orca editor width and avoids adding an Orca capability. The new command is visible in the host’s approval flow.
