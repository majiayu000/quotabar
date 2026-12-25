# Changelog

All notable QuotaBar changes should be summarized here before a release is cut.

## Unreleased

- Show an unpriced usage summary as `—`, and round partial cost references down so the workspace, preview and JSON/SVG exports do not overstate a known minimum.
- Refresh Today and the daily trend after local midnight even when the cached cost report has not expired yet, and count each unreadable log line once instead of once per period.
- Explain the ≥, ≈ and — marks on exported value cards whenever a listed service shows one, not only when the total does.
- Keep separate Codex quota windows with unusual lengths apart (for example 90 minutes and 2 hours), so their labels and depletion forecasts no longer mix.
- Update Tauri to 2.13, its plugins, React to 19.3 and the HTTP client.

## 0.8.2 - 2026-12-22

- Keep the Codex local pace and weekly token estimate available when a session file contains an event without a normal payload. One such line made both fail with "Local pace unavailable".
- Show the same remaining Claude quota in the overview and the detail view.
- Keep sources that failed to load visible in subscription value totals.
- Fix the Codex weekly GPT-6.3 Astra row labelled as measured on this device collapsing to a tiny number when several Codex sessions run at once. The sessions record the rounded quota in an interleaved order, which cut every real sample short; a quota rise that local requests could not explain was then used instead. In one real week the row showed about 0.75M tokens/week; it now shows about 3.7B, in line with the 3.6B price-based conversion.
- Base the quota depletion forecast on the current rolling hour only, ignoring readings dated ahead after a clock change, and keep subscription-value lower bounds when formatting their labels.
- Keep monthly budget edits made in another settings window instead of replacing them, and show zero remaining when the pace estimate reaches exact exhaustion.
- Stop showing a quota exhaustion forecast once its projected time has passed; the next usage reading can produce a new one.
- Update locked Rust dependencies to clear 27 RustSec advisories, and audit npm and Cargo lockfiles in CI.

## 0.8.1 - 2026-12-16

- Stop suggesting an account switch based on a quota window whose reported reset time has passed.
- Hide the previous Codex week’s local value estimate at reset, even if the local and official snapshots still agree on the old window.
- Show the date of an activity record saved ahead of the local clock (for example after a clock correction), instead of calling it just updated. Such a record no longer hides a new matching one.
- List Codex reset credits by when they actually expire, including expiry times written with different time-zone offsets. Credits without an expiry date come last.
- Account for GPT-6.3 Astra's 3× included usage when converting the Codex week into other models. In an Astra-heavy week the GPT-6.2 Sol estimate was about 3× too high (one real week: 14.2B → 4.8B tokens). Rows without a local sample now say they are converted, not measured.

## 0.8.0 - 2026-12-12

- Estimate remaining Codex tokens from actual weekly consumption. Show local single-model samples separately from API-equivalent estimates for GPT-6.3 Astra and GPT-6.2 Sol.
- Use independent model prices with offline rates for GPT-6.2 and 6.3 Astra and GPT-6.2 Sol, including requests above 272K input tokens.
- Hide expired and unmatched community samples and use the current week's pace when recent history is insufficient.

## 0.7.5 - 2026-11-23

- Open the quota panel again when left-clicking a QuotaBar tray icon on macOS 27, instead of the context menu. Right-click still shows the menu. This comes from updating Tauri to 2.12.6, which includes the upstream tray-icon fix.
- Label the Codex weekly token estimate's Sol row as GPT-6.2 Sol. Its API prices match 6.1 Sol, so the displayed token numbers are unchanged.
- Fix choosing a project with the mouse on macOS. The project filter closed on mouse-down before the click reached an option, so only keyboard selection worked there; clicking the filter button a second time now closes the list as well.
- Keep the output speed hint usable on macOS 13 and older, whose system web view has no Popover API. The hint text no longer stays on screen there, and hovering, focusing or clicking its `!` button no longer replaces the workspace with the fatal error screen.
- Delete the usage-analysis startup snapshot that 0.6.0 and earlier left in the cache directory (`analysis-reports-v1.sqlite3`) the next time a report is saved. Since 0.7.0 nothing read that file, but it stayed on disk with its project paths and session titles.
- Update locked npm packages that had high-severity security advisories (including vite and source-map-js).

## 0.7.4 - 2026-11-10

- Label the shared Claude Fable weekly quota as Fable, including Fable 5.2 usage, instead of implying it belongs only to Fable 5.
- Verify Fable 5.2 API-equivalent costs through the public price catalog, including separate 5-minute and 1-hour cache writes.

## 0.7.3 - 2026-11-07

- Make the project filter searchable by project name or decoded path, distinguish same-name projects, and keep long paths within the picker. Preserve exact source paths when filtering and support keyboard selection.
- Align the source and model focus indicators with the complete control border, including its icon, instead of drawing an offset inner outline.

## 0.7.2 - 2026-11-06

- Add a hover and keyboard-focus hint beside output speed in session lists and details. Explain that the median includes time to first token and recorded reasoning tokens, and that Claude Code and Codex timings are not a direct model benchmark.

## 0.7.1 - 2026-11-06

- Fix the macOS menu-bar popover appearing near the bottom of the screen after upgrading to 0.7.0. Restrict Windows notification-overflow anchoring to Windows; macOS and Linux retain their native tray-icon positions. Windows taskbar positioning is unchanged.

## 0.7.0 - 2026-11-05

- Read Claude's native JSONL session titles in Usage details, including sessions without a title index. Keep explicit renamed titles ahead of generated titles and leave untitled sessions on the project/session fallback (#215).
- Show each session's median output speed (tokens/s) in Usage details, with a per-model breakdown, for every source whose logs time each response: Claude, Codex, Grok, Qwen, Copilot, Pi, Senpi and Kimchi (ccstats 0.12). A response is timed from its prompt or tool result to its last output, including time to first token. Sources that do not log per-response timing, and sessions without measurable responses, show — instead of 0 (#215).
- Drive the Codex tray and its 80/95 alerts from the most constrained window instead of always preferring weekly, so an exhausted 5-hour window no longer shows as a low weekly percent.
- Dock the Windows tray popover to the taskbar when its icon sits in the notification overflow flyout (`^`), where Windows 10 puts new icons by default, instead of floating it at the flyout position (#186).

## 0.6.0 - 2026-10-11

- Show Codex weekly token capacity as Astra and GPT-6.1 Sol. Convert Sol at the standard API input/output/cache-write price ratio (5×) in both the local and community views. Community Astra comes from the 2026-10-11 observatory snapshot (≈914.8M observed); community Sol is that same 5× conversion.
- Hide macOS tray items retained by cycling through native visibility instead of leaving zero-width slots. Configure autosave synchronously and propagate native visibility errors; retain the disabled-item removal and saved-position behavior.
- Read native Windows Claude Code subscription credentials from the user profile or `CLAUDE_CONFIG_DIR`, without refreshing or writing tokens. Distinguish file-read failures from expired logins and localize the recovery guidance.

- Connect the published ccstats 0.11 SDK so desktop session provenance and native source read errors reach installed builds.

- Keep failed source reads visible in desktop analysis and avoid displaying unknown daily usage as zero.
- Show contributing native session files when the statistics SDK supplies provenance, with an explicit unavailable state otherwise.


- Hide Antigravity from the switcher, overview, desktop quota views, settings, favorites and menu bar until its quota can be tracked; it only ever showed a placeholder. Saved favorites, tabs, panel and tray preferences that mention it are ignored, and one menu bar icon always stays enabled.

- Separate the "Last successful read" label from its time in quota cards (previously rendered as "read09:30 AM").

- Keep today's API-equivalent cost, tokens and pricing status visible beside the overview trend in Chinese and English. Selecting a bar updates that summary in place; opening the day's filtered history now takes an explicit action. Unknown prices stay `—`, partial totals show `≥`, and days with incomplete pricing are marked on the cost chart.

- Add a subscription value report: optional per-provider monthly plan prices in Settings → Accounts (never assumed), a desktop workspace section comparing this or last calendar month's local API-equivalent estimate with those prices as a value multiple, and JSON / SVG share-card exports that honor the hide-source toggle. Keep `≥` / `≈` / `—` cost semantics and exclude GPT-Reserve complimentary usage from Codex value.

- Estimate whether each quota window runs out before its reset from the last hour of successful reads, in provider details and on the overview headline. Unknown or stale pace shows no estimate.
- Show one overview hint pointing to another connected account with substantially more remaining quota when the most constrained window is low or estimated to run out before reset. Stale or failed readings never produce the hint.
- Remove a disabled provider's macOS menu bar item instead of collapsing it to zero width, and restore its saved position when it is turned back on. Trays hidden by cycling stay collapsed.
- Renew Grok credentials inside the official CLI's early-invalidation window and retry billing once after 401/403 when the rejected credential has a refresh token. Keep the selected account through renewal, allow immediate authentication recovery after successful renewal, and preserve disconnected errors when renewal or the retried authentication fails.

- Let Grok session renewal finish saving credentials after the 20-second request deadline, prevent overlapping helpers, and retain matching-account last-known quota for up to 15 minutes with renewal errors shown. Reap completed helpers before applying the current refresh request’s retry policy.
- Adopt ccstats 0.9.1 for stable model-alias price precedence and lock agent-sessions 0.2.1. SDK-versioned caches discard previous estimates after the upgrade.
- Make macOS startup scripts target the installed app explicitly. Stage complete bundles before shutdown, wait for exit, and replace rather than merge app contents; propagate stop and install failures.
- Show a status recheck when Launch at Login cannot be confirmed, instead of claiming the system setting stayed unchanged.

## 0.5.9 - 2026-09-30

- Fix Linux AppImage startup in Firejail and other environments that mount the image as a different user. Make the bundled launcher executable by all users.

## 0.5.8 - 2026-09-30

- Fix the Linux AppImage icon link so it remains valid after distribution and passes the AppImage catalog's required-file check.
- Automatically refresh the public model price catalog through ccstats for cost summaries, daily charts, and Grok period estimates. Include GPT-6.1 Sol standard and long-context rates from the catalog; newly cataloged models no longer require a QuotaBar release solely to add prices.

## 0.5.7 - 2026-09-30

- Format Codex credit balances with locale-aware thousands separators and at most two decimal places, instead of showing the raw decimal string (for example, `60975.9865140000` becomes `60,975.99`). Preserve zero, unavailable, and unlimited states.

## 0.5.6 - 2026-09-29

- Add a shared, persistent 100% / 125% / 150% interface-size setting. Scale tray dimensions with the content and keep the popover anchored inside the monitor work area (#186).

## 0.5.5 - 2026-09-29

- Renew expired Grok sessions through the installed official `grok models` command when refresh credentials are available. Retry failed renewal automatically and offer opening Grok instead of immediately requiring a new login.
- Keep the Windows tray popover anchored to its icon on every resolution and scale ([#186](https://github.com/majiayu000/quotabar/issues/186)). Placement now uses the work area and scale of the monitor holding the icon, keeps an 8-logical-pixel gap, re-anchors after content resizes instead of growing into the taskbar, and applies the final size after crossing onto a monitor with a different scale.
- Disable the Windows tray's native shadow and border so hidden frame insets do not push the popover beyond its calculated position. The analysis window and macOS shadow are unchanged.

## 0.5.4 - 2026-09-26

- Make the Codex weekly token source switch cover the whole title row. When a local estimate exists, tapping flips local and community views. When it does not, tapping explains why and how to get a local week; an explicit retry stays on that hint, not on the title.

- Keep today, week, and month API-equivalent tiles visually even in the tray. The primary-range ring was leaking through the compact override and made only Today look shadowed.

- Distinguish local estimates with green source badges and community references with blue badges in light and dark themes, preserving the flip transition. Keep the community color independent of the tray's green accent override.

- Simplify Codex weekly token capacity to Astra and GPT-5.6 Sol in Chinese and English. Calculate Astra from this device's weekly API value and input/cache/output mix, including mixed-model usage without a single-model sample requirement; convert Sol at the dated API price ratio (2.5×). Prefer local values and let users flip the source badge horizontally to switch to attributed Pro 20× community references. Keep mixed API value and diagnostics collapsed.

- Keep six-digit API-equivalent cost amounts readable in the tray and consistently display USD amounts with the `$` symbol.

- Adopt the published ccstats 0.9.0 SDK and agent-sessions parser from crates.io, replacing the bundled SDK archive and local patches. Preserve Reserve exclusion, model estimates, and SDK-versioned cost caches.
- Submit the signed macOS DMG itself for notarization after verifying the enclosed app. Require an Accepted result, retry ticket stapling within a bounded window, and validate the DMG before publishing artifacts.

## 0.5.3 - Unpublished candidate (2026-09-26)

- The existing tag is retained. Its macOS artifact workflow failed because the DMG was signed but not submitted for notarization; this candidate was not published as a public release.


- Replace the bundled ccstats source archive and local patches with a registry dependency on ccstats 0.9.0. Reserve exclusion and model estimates are included in the published upstream SDK.
- Use the SDK's public version constant for cost-cache identity and remove local SDK preparation from development and CI.
- Lock the published ccstats and agent-sessions packages from crates.io for reproducible builds.

## 0.5.2 - 2026-09-16

- Exclude GPT-Reserve complimentary usage from Codex weekly value and token estimates, while preserving general usage analytics and provider-reported quota percentages. Show the exclusion in Chinese and English.

- Localize Codex weekly valuation failures using structured missing-model data; retain raw SDK errors in collapsed diagnostics instead of mixing English errors into Chinese copy.

- Add a shared Simplified Chinese / English language preference for tray panels and the desktop workspace, with system-language detection, live switching and cross-window synchronization. Centralize UI copy, accessibility labels, date/number formatting and notification messages; keep quota identifiers independent of translated labels.

- Unify quota percentages, rings, progress bars and alerts around remaining capacity, retaining low-quota warning colors. Remove the Codex update-time row above quota details.

- Keep provider navigation bounded with three persisted favorites and an All picker supporting search, connection/usage status, keyboard dismissal and a scrollable service list.

- Redesign the tray overview with large provider rings, quota windows and reset times. Preserve missing-data, stale-data and recovery states; display remaining quota consistently.
- Share lightweight provider tabs, compact actions and solid-color quota indicators across tray pages. Provider details start directly with quota and usage content and retain estimates, bonus resets, costs and trends.
- Organize settings into Display, Alerts and Accounts. Persist overview percentage and weekly-detail preferences while keeping the most constrained limit in the headline.
- Standardize common usage/reset copy and display failures when cost trends cannot be read.
- Keep Grok polling after login and network failures, check local credential expiry before cached quota, and automatically recover after `grok login`. Distinguish API authentication rejection from confirmed local expiry.

## 0.5.1 - 2026-09-11

- Keep the Grok pool-value card when local inference pricing is incomplete, and scale the observed dollars to full local-turn coverage.
- Feed Cursor's signed-in IDE session into local cost and load dashboard usage events through QuotaBar's HTTP client so the monthly card is not stuck at $0.
- Keep Grok tray copy in Chinese so the pool-value card does not mix English labels with Chinese notes.

## 0.5.0 - 2026-09-11

- Keep Hide Dock on the native preference across restarts instead of letting a missing webview cache turn the icon back on.
- Tie cost-cache identity to the vendored ccstats version at build time so SDK bumps cannot reuse stale snapshots.
- Show used quota percentages and matching progress bars in the tray overview instead of remaining quota.
- Remove redundant summary headers from every provider detail panel while retaining quota details and error messages; rename 总览 to 额度用量 in tray and desktop navigation.
- Rebuilt both windows around the getdesign.md Linear reference: shared dark/light tokens, a flat menu quota list, a compact desktop navigation bar, and grouped settings. Preserved quota reads, recovery, filters, session details and exports.
- Align remaining quota bars with their numbers, label used quota in navigation tooltips, and remove the ambiguous All percentage.
- Put records first on desktop detail pages, restore the tray analysis entry, and clarify shared Chinese controls and theme scope.
- Improve light-theme contrast and small text, reflow narrow tray navigation, and expose a dedicated source recheck action.
- Show unknown history costs explicitly and replace decorative model-cost bars with actual labeled amounts.
- Refresh the landing preview with clearly labeled illustrative data and separate installer use from source-build prerequisites.
- Keep tray navigation on one scrollable row; place a single usage-analysis action in the footer and shrink the window cap from 620px to 582px without the old 24px padding.
- Drop the Overview connection-count header so the tray opens on remaining quota.
- Skip the 120s Grok success cache on Refresh so a manual recheck hits the network.
- Label Grok Full pool dollars as extrapolated from the Build share, not the pool gauge percent.
- Keep last-good Grok usage across 429 and other non-auth HTTP errors instead of flashing disconnected.
- Return Grok last-good usage with an error and a 15-minute age cap instead of presenting it as a fresh success.
- Hide Grok extra credits unless used, cap, and prepaid cents all parse; missing cents are not $0.00.
- Show n/a when Codex credits exist without a balance instead of treating a missing value as 0.
- Let Cursor Refresh skip the 120s success cache so a manual refresh hits the network like Claude.
- Keep last-known tray percents labeled in the tooltip when a provider refresh returns an error, without changing the percent, ring, or icon style.
- Version local cost cache keys and snapshots, reject future timestamps, and label cached or stale cost data.
- Surface skipped and parse-error counts on local cost summaries, and prefer ccstats estimated USD when recorded cost is missing.
- Keep unpriced local-cost days as a sparkline gap or n/a instead of drawing them as $0.00.
- Ignore slower in-flight tray IPC completions so the skip-cache cannot hide a newer icon tuple until the 60s force tick.
- Omit Grok product rows that lack `usagePercent` instead of drawing a fake 0%.
- Move Cursor `state.vscdb` sqlite open and query onto `spawn_blocking` so a locked database cannot stall other quota and tray commands.
- Clear Codex and Cursor tray connection after a later current-generation fetch failure instead of keeping the previous percent.
- Show Antigravity as Preview instead of Offline while quota tracking is still a placeholder.
- Drive Cursor 80/95 alerts from the most-constrained dashboard window; the tray still shows Cursor Models.
- Write Claude and Codex diagnostic logs to the OS cache or local data directory on Windows and Linux, keep macOS on `~/Library/Logs/quotabar`, and skip logging when that directory cannot be resolved.
- Apply the saved Hide Dock preference during native startup so the Dock icon does not flash before the webview mounts.
- Keep Codex used percent above 100 when ChatGPT reports an over-limit week, instead of clamping it to 100 at parse. Tray PNG digits still cap at 100.
- Align the marketing site with 0.5.0 and honest privacy copy: quota polling talks to providers you already use, tokens never go to QuotaBar, and cost estimates stay local.
- Label Overview local cost as Claude, Codex, and Cursor instead of All providers, and say Grok and Antigravity are not in that total.
- Drive the Claude tray, switcher percent, and 80/95 alerts from the hottest quota window instead of `weeklyTotal`.
- Explain remaining quota and reset timing in high-usage tips, distinguish imminent resets, and suppress advice from stale data.
- Enlarge provider labels, wrap navigation and freshness text, lead Overview with remaining quota, and collapse secondary usage details. Clarify API-price estimates are not actual bills.
- Automatically show detected services until users choose their own panel visibility; keep disconnected services reachable and add a setup shortcut.
- Replace the misleading All percentage with connection counts and label each provider percentage with its quota window.
- Track successful quota refreshes per service; failed refreshes no longer advance the displayed timestamp.
- Start new installs on Overview with service detection, login instructions, and connection checks.
- Add a resizable desktop workspace alongside the existing independent provider tray panels.
- Add unified local usage analytics, projects and sessions, custom date ranges, daily/hourly history, activity calendar, token composition, and period comparison.
- Read source-provided session titles and support local manual names without sending conversations to a model.
- Save privacy-scoped JSON/SVG summaries, keeping session titles and paths out of exports.
- Restore the latest matching report from disk on startup while refreshing data in the background; show an accessible loading animation before the first report is available.
- Require a valid local Claude login before quota requests. Failed reads stop automatic retries; manual rechecks respect persisted rate-limit deadlines and synchronize App/Tray state.
- Guide disconnected Claude and Grok accounts through login recovery instead of showing raw errors as the main action.
- Include a checksummed, pinned ccstats SDK source archive so a standalone checkout can build the app.

- Add a Settings Launch at Login toggle backed by the OS login item.
- Add All / single-service settings presets, and split monthly budgets from alerts.
- Notify at 100% used and when a Codex bonus reset is unused at 100%.
- Keep last Codex weekly value visible as Last estimate when the official week is exhausted, and make leftover bonus resets a dashboard jump.
- Drive the Cursor tray from the Cursor Models pool instead of the highest dashboard bar.
- Stop caching disconnected Cursor payloads so a transient empty body cannot pin "not connected" for 120s.
- Keep Grok pool value available when valid `turn_completed` records omit the optional usage object.
- Keep last-good Cursor usage across 5xx and 429 responses instead of flashing disconnected.
- Toggle the macOS popover from a tray click instead of hiding-on-blur then immediately showing again.
- Collapse cycling macOS tray icons by status-item length instead of removing and recreating NSStatusItems.
- Return Claude last-good quota with an error and a 15-minute age cap instead of presenting hours-old data as a fresh success.
- Keep tray-enabled providers on a 60s poll while the popover is hidden, and stop writing a wall-clock "Updated" stamp onto unchanged tray data.
- Move Claude keychain reads and tray main-thread waits off Tokio worker threads, and rotate the Claude log at 2MB.
- Persist settings and events outside React state updaters, and only clear a toast when it is still the active message.
- Saturate Codex `limit_window_seconds` when converting to minutes so huge API values cannot overflow.
- Pin Codex weekly quota and local cost summaries to one ccstats revision so pricing and dedup stay aligned.
- Detect transient OS errors by errno and error-chain source instead of `os error 24` substrings.
- Scope Codex last-good account info to the current `auth.json` stamp so a transient read cannot show the previous account.
- Scale local Grok CLI cost by the Build product share instead of the full-pool used percent, and stop treating missing product percents as zero in the official total.
- Stop Grok panel validation from comparing estimate fields that the backend copies from the same official payload.

## 0.4.1 - 2026-09-01

- Build separate macOS DMGs for Apple Silicon and Intel runners.
- Build a Linux x64 AppImage on Ubuntu 22.04.
- Read Cursor's current authenticated usage summary and show separate Cursor Models and Other Models usage.
- Require every release manifest to agree on the application version.
- Add SHA-256 manifests to every desktop artifact and an opt-in, fail-closed
  Developer ID signing and notarization path for macOS release candidates.

## 0.4.0 - 2026-08-31

- Keep enabled provider trays as independent macOS menu-bar extras instead of collapsing them into one Codex slot on macOS 26.
- Added Grok Build quota tracking: SuperGrok weekly/monthly pool, product mix, extra credits, and a per-provider tray.
- Estimate SuperGrok pool USD value from ccstats' durable per-inference ledger and cache-aware, long-context pricing, scaled by the official used percent.
- Preserve the exact official Grok billing-window timestamps and fail closed when inference pricing coverage is partial or malformed.
- Added Codex weekly API-equivalent USD and token estimates from the ccstats SDK,
  while keeping estimate failures isolated from official quota and pace data.
- Show the Codex weekly value estimate against the official 7-day window even
  when the local CLI snapshot reports 0% or lives in the primary slot.
- Preserve over-limit Cursor usage while deriving truthful reset dates, normalize only the tray IPC boundary,
  cache generated tray PNGs, and stop Overview cost work while the popover is hidden.
- Updated the application version to 0.4.0 and refreshed the credential-free browser-preview screenshot.

## 0.3.1 - 2026-08-22

- Added a validated Codex weekly quota pace projection, including projected usage at reset, risk status, and estimated depletion time from the ccstats SDK.
- Kept weekly pace failures isolated from official Codex quota data and rejected stale, cross-window, or divergent local snapshots instead of displaying misleading projections.
- Hardened concurrent Codex refreshes and account-scoped quota caching against stale or partial state.
- Made provider switcher transitions transactional and reduced unnecessary forced tray icon resynchronization.
- Reduced repeated local cost parsing with multi-range summaries and cached snapshots.
- Updated the application version to 0.3.1 and refreshed macOS and Windows release artifacts.

## 0.3.0 - 2026-07-17

- Surfaced settings storage read and write failures instead of silently degrading, including background-write failures.
- Prevented stale provider refreshes from overwriting newer state and made popover visibility failures observable and fail closed.
- Committed notification deduplication only after delivery and kept fatal frontend diagnostics safe and observable.
- Removed sensitive Claude credential fragments from diagnostics, unused Codex stats wiring, and the obsolete priority price override.
- Split legacy and redesigned stylesheets into smaller modules without changing their rendered output.
- Created the annotated v0.3.0 source tag. No GitHub Release artifacts were published for this tag.

## 0.2.0 - 2026-07-06

- Added an artifact-only GitHub Actions workflow for macOS and Windows release bundle inspection.
- Added SECURITY, CONTRIBUTING, and CODE_OF_CONDUCT files for public project readiness.
- Replaced the disabled Tauri CSP with a restricted policy for bundled UI assets and IPC.
- Clarified first-release gates, source-build fallback, and the no-auto-publish release boundary.
- Reduced local cost refresh work by using ccstats multi-range summaries for Today, This Week, and This Month in one pass.
- Added a browser-preview demo proof screenshot and documented its no-credential capture scope.
- Report an explicit desktop-backend-unavailable error when the UI is opened outside Tauri.
- Added CI coverage for frontend tests, frontend build, Rust formatting, Rust check, and Rust tests.
- Added GitHub issue templates and a pull request template.
- Documented release artifact paths and current limitations.
- Existing application version. Historical release notes were not tracked before this changelog.
