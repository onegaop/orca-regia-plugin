# Changelog

## 0.9.1 (onegaop fork)

- Merge upstream 0.9.1 while keeping the read-only workspace board, bounded refresh, CLI diagnostics and long-name layout.
- View context-window usage from the optional state file. To include a paired server, opt in through the plugin settings.

## 0.9.1 — 2026-11-30

- The description of the plugin in the marketplace has been rewritten.

## 0.9.0 — 2026-11-30

This release brings fixes for Windows and Linux and support for paired Orca servers, most of them contributed by people who use Regia. Thank you to Simple-YU-268, wolverin0, pangpang778, CoolLoong and ryanlawyer.

The original upstream release kept its existing capabilities and settings.

### New

- **Paired Orca servers.** Off until you turn them on in the new **Paired servers** menu at the bottom of the Overview. When on, each server's bots, items, workspaces, messages and automations show next to this computer's. A click or a choice about one of them goes to its server, or does nothing. A server that does not answer is named, keeps its bots and items on screen marked as not updated, and is left alone for a minute. Thanks to ryanlawyer (#1).
- **Context windows**, if your state file carries them: a ring on each agent's and bot's picture (green below 60%, amber from 60%, red from 80%) with the number next to it, "context ≥80%" and "60-80%" in the scoreboard, and a Context view with everyone, fullest first. An agent without a number gets no ring: nothing is estimated. Without a state file, nothing changes. The README lists the fields the file needs, with an example.
- **The CLI's name instead of the provider's**, when it is known and all of that provider's agents run it: on the agent's card, in the tooltips and in the scoreboard ("2 of 4 Claude Code agents working now"). No new logos.

### Fixed

- **Windows:** with Orca before 1.4.280 the plugin worker starts without `APPDATA` and `LOCALAPPDATA`, so every CLI call failed. They are now put back for the CLI, and the CLI is called by its full path. Choices sent to a bot use the same environment. Thanks to Simple-YU-268 (#3) and wolverin0 (#4).
- **Windows:** bots' mascots are read from the Orca app wherever it is installed. Thanks to pangpang778 (#9).
- **Linux:** the CLI is found in Orca's data folder, in the installed app, then as `orca-ide`. A plain `orca` is never run, because on Linux that is the GNOME screen reader. Thanks to CoolLoong (#5).
- **A `bot list` that does not answer no longer takes the panel down.** The last full list stays on screen with an amber line saying how old it is, the list is asked again every minute in the background, and Refresh always asks again. Choices already sent are not forgotten in the meantime. Thanks to wolverin0 (#6).
- **One slow bot no longer holds up the others:** its read is skipped for a minute and its last data stays. The queue's own reads are never skipped.
- **"Data stalled"** in the status bar now needs every source to be down. With only the CLI silent, it warns that the queue may be out of date.
- **If you clear the state file setting** while a view that needs it is open, the panel goes back to the Overview. A file that cannot be read for a moment keeps the view open and says so.

### Not covered yet

- Bots on a remote Orca server still show the drawn icon instead of their avatar, because Orca does not expose those pictures (#7).
- Tested on macOS and in Linux virtual machines; not yet on real Windows and Linux desktops or with a real paired server. Reports are welcome.

## 0.8.9 (onegaop fork)

- Open **Regia** in the current workspace's built-in Orca browser. A second click focuses its existing tab. Closing the tab lets the next click open a new one.
- Authorize the read-only dashboard through the tab's in-memory credential. Orca saves a public dashboard URL, and failure logs identify the failed opening step.
- Wait for the dashboard document before authorizing it. A temporary page startup failure can retry once on the same tab.

## 0.8.8 (onegaop fork)

- Click **Regia** in the Orca status bar to open the dashboard in your default browser. The standalone board replaces the editor entry and uses the full browser window.
- The board reads authenticated in-memory snapshots from a listener on `127.0.0.1`. Only a click starts it, and it shuts down after five minutes of inactivity or when the worker stops.

## 0.8.7 (onegaop fork)

- Log bot roster query failures and recovery, distinguishing timeouts, Orca errors, process errors, and malformed responses.
- Remove the right-sidebar contribution. The dashboard remains available through **New Regia Dashboard** in a workspace, and the status bar continues to show health.

## 0.8.6 (onegaop fork)

- Publish an early snapshot during a refresh and bound CLI reads to a 12-second round with at most three concurrent queries. Failed background queries cool down for a minute. Manual refresh can retry them.
- Keep the last successful bot roster when a paired lookup fails and show the CLI fault with the original roster timestamp. Adapted from [cryptosecco/orca-regia-plugin#6](https://github.com/cryptosecco/orca-regia-plugin/pull/6), whose f20fb085c change by wolverin0 builds on #4. The Windows environment and path changes are outside this release.
- Keep long display names within their cards. The diagram preserves the full name in its tooltip. Open the same dashboard in a workspace editor tab with **New Regia Dashboard**.

## 0.8.5 — 2026-11-27

- The options of a question in the Queue are buttons, one per line, with the recommended one marked; an item with several questions gets one group per question, and an option's note shows under its label.
- A new menu in the Queue, **Send choices to**, under "Decide now": nobody (the default) or one of your bots. Nobody: a click sends nothing; it copies your answer and opens the chat of the bot that asked. A bot: a click sends your choice to that bot as a status message, once, so it can record it on the item. The card says "Sending…", "Sent at 10:42" or "Not sent" with the reason. Picking a bot sends nothing, and nothing is ever sent without your click.
- Same capabilities and settings as 0.8.4: the pick is kept in the plugin's own storage, so updating does not ask for approval again.

## 0.8.4 — 2026-11-26

- Fixed: a bot counted once per chat. Orca lists every chat a bot has ever had in its home, old and finished ones included, and the Office made an avatar of each: with about ten bots the bots' room could show 65 avatars and the Office 74 agents. Now each bot is one avatar, known by its id, with the state of its most active chat (waiting on you, then working, then in error, then the latest) and a click opens that chat. The Office tab, the scoreboard, the "all" and "idle" counts and the status bar count the same avatars. Workers a bot started stay agents, one each. A chat that waits on you is still among what waits on you.
- Fixed: a bot's workspaces are matched by id, not by name, so a bot with a workspace called "main" no longer gets every other project's "main" and its agents.
- Fixed: the same bot listed twice by `orca bot list` (once from a paired server that is the same Orca) is one bot. With the optional state file, an agent that edits a bot's files from a project stays an agent of that project.
- Same capabilities and settings as 0.8.3: no new approval.

## 0.8.3 — 2026-11-26

- CLI marks: the scoreboard and the Office show the `>_` of Codex and the mark of Grok CLI instead of a plain shape. Claude Code and Gemini CLI keep a plain shape with the name written: their owners' trademark rules ask for permission first. Details and attributions in NOTICE.md.
- The audit sandbox, if you have one: when `~/orca/sandbox/` exists and a run is going, the scoreboard says "N in sandbox" and "N blocked", whoever runs third-party code gets a lock and walks into a fenced Sandbox room in the Office, every blocked attempt flashes red, and a click opens the run, live, then its log. The status-file format is in the README. Without that folder nothing appears, nothing is read and nothing is watched.
- Same capabilities and settings as 0.8.2: no new approval.

## 0.8.2 — 2026-11-24

- The Office is a map: one room per project, one avatar per bot and agent, at a desk when working, with a question mark when waiting on you. The list is one click away.
- The scoreboard goes from total to detail: agents working, then by provider, then waiting and failing. A number opens the list of those agents.
- Quieter pages: fewer colors, decisions as cards, long explanations behind "how to read this"; the header speaks only when a source stops answering.
- If the optional "State file" setting is filled in and the file stops updating for more than a minute, a red band and a red status bar item say so, and its last data stays on screen marked "not updated since". Without that setting nothing changes.
- Fixed: two worker cards could overlap in the diagram.
- Same capabilities and settings as 0.8.1: no new approval.

## 0.8.1 — 2026-11-21

- Smaller package: screenshots as WebP at 1600×1000.

## 0.8.0 — 2026-11-21

- First public release: a read-only control room for Orca bots in the right sidebar, with four views (Overview, Queue, Flows, Office), a status bar item and a desktop notification when something new waits on you.
