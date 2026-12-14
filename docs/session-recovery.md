# Session lifetime and recovery

The app uses an HTTP-only PHP session cookie. CSRF tokens belong to the server
session, have no independent expiry, and can rotate when identity changes.
Browser trip-storage failures must not be interpreted as session expiration.

The production PHP configuration inspected on December 13, 2026 reports
`session.gc_maxlifetime=1440`, `session.cookie_lifetime=0`, and file-backed sessions.
The 24-minute value makes inactive session data eligible for cleanup; it is not
an exact logout deadline. These are host settings, not app constants.

After login, Order Filler sends an authenticated `GET /api/session/` every five
minutes. The endpoint opens the existing session and returns its user ID with
`Cache-Control: no-store`; it does not load trips or write to the database.
The heartbeat does not read or write browser storage.

A failed heartbeat retries after 15 seconds. A transport failure uses the normal
reconnect loop, then retries the heartbeat after the session reconnects. A
reachable HTTP 500 does not mark the app offline. Confirmed HTTP 401 pauses
heartbeats while the reconnect loop continues checking the cookie session every
15 seconds. A recovered session reconnects and syncs without reentering credentials.
Logout stops both loops. Foreground/page restoration checks any
overdue heartbeat, and overlapping checks are suppressed. Browser suspension can
prevent timers from running, so this cannot preserve a session indefinitely while
Chrome is suspended or closed.

Required login does not cover an automatic completed-trip summary or the
successor trip's input workflow. After the user confirms or cancels the
numberpad/voicepad, a themed confirmation offers **Connection Lost / Log in now?**
with **OK** and **Cancel**. A visible **Closes in 10s** countdown dismisses it after
ten seconds. Only OK opens login. Cancel or timeout leaves the main UI visible
and suppresses repeated prompts; silent reconnect checks continue. The cloud
control remains an explicit way to reconnect/login. Confirmation retains queued
data and preserves the previous trip end as the next trip start.

Offline Trip Summary keeps the completed trip's local Standard, Actual, and
Percent, plus cached aggregates when available. A read that discovers an outage
also falls back to these local results. Retry and Login remain alongside OK.
OK enters the successor offline. A successful explicit Retry/Login syncs data,
reloads the results, and advances to the successor numberpad. Failure retains
the summary and its controls with an error message.

Regression checks:

- `node tests/session-heartbeat-browser.cjs`
- `node tests/summary-login-handoff-browser.cjs`
- `node tests/summary-reconnect-browser.cjs`
- `RECONNECT_AUTOMATIC=1 RECONNECT_FULL_STORAGE=1 node tests/offline-trip-handoff-browser.cjs`
- `node tests/automatic-reconnect-browser.cjs`
- `node tests/storage-open-failure-browser.cjs`
