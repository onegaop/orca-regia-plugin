# Regia 0.8.7 diagnostics and entry points

## Purpose / Scope / Constraints / Acceptance

Distinguish roster timeouts from other CLI failures in plugin logs. Remove the right-sidebar entry. Keep a working dashboard entry while the user chooses a larger display surface. Publish from the feature branch to the fork's main.

## Current State / Progress / Next Action / Blockers

Diagnostics and manifest changes are ready on iron/regia-refresh-layout. A native Workspace board location requires an Orca host extension point. Orca 1.4.319 does not expose one.

## Discoveries / Failed Approaches

The Workspace board toolbar button calls the renderer's board toggle directly. The plugin command action can invoke the built-in board, and the replacement metadata can intercept supported command routes. Neither offers a place to render a plugin dashboard in the board.

## Decision Log

Remove both the right-sidebar panel and its toggle command. Preserve the existing editor and status readout. Log actual failed roster probes and recovery with bounded codes and timing, while leaving the refresh budget and cache behavior intact.

## Validation Evidence

39 plugin tests passed. The tests exercise timeout and structured Orca errors, a nonzero CLI subprocess, log omission of sensitive messages, cache retention and recovery, and the editor-only manifest. Orca plugin validate, inspect and check passed. The installed version was left for the user to update.

## Outcomes & Retrospective

Diagnostics can now separate a CLI timeout from a host-reported error. The editor remains available pending a separate decision on how to open a larger dashboard.
