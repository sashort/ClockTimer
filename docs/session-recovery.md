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

When the automatic end-trip summary cannot connect, it is skipped and the
successor numberpad opens directly. Its start remains the exact previous trip
end. Reconnect attempts run on a one-second cadence outside action transactions,
with only one attempt in flight. Stalled summary reads time out after 15 seconds.
Switching between touch/voice input or editing nested trip settings does not end
the input workflow.

Confirming or canceling successor input then shows the completed-trip summary.
It retains that trip's local results and polls each second without replaying
speech or rebuilding unchanged rows. The successor is excluded from this
completed-trip presentation. Restoring the connection does not reopen input.

Unresolved status reads **Attempting to reconnect…**, adding **Login required.**
when the server requires authentication. Only then is Retry shown; it opens
login. There is no countdown prompt or Cancel in this summary. OK carries a
themed warning triangle while unresolved. It closes the summary; the reconnect
message moves to the main recovery banner, with Retry if login is needed.
Background reconnect continues while the closed summary stops fetching trip
results. Its warning clears once the session recovers and queued changes sync.

Disconnects and reconnects use the existing cloud rotation plus one color flash
per state change. Default uses gold/light blue, Halloween orange/purple, and
Christmas red/green. Normal one-second polls do not repeatedly flash. The cloud
settling animation reads the latest state so a second outage is not hidden by
an earlier reconnect's delayed callback.

Healthy end-trip summaries keep the existing summary → OK → numberpad flow.

Regression checks:

- `node tests/session-heartbeat-browser.cjs`
- `node tests/summary-login-handoff-browser.cjs`
- `node tests/summary-reconnect-browser.cjs`
- `RECONNECT_AUTOMATIC=1 RECONNECT_FULL_STORAGE=1 node tests/offline-trip-handoff-browser.cjs`
- `node tests/automatic-reconnect-browser.cjs`
- `node tests/storage-open-failure-browser.cjs`


After a successful reconnection, the main cloud finishes its existing flip,
stays fully visible for 60 seconds, then fades over 200 ms. A new loss cancels
that presentation immediately and retains the normal offline cloud and Retry
interaction. The hold is visual only and is not an aria-busy operation.
Christmas frost is a noninteractive top-layer decoration; it never causes the
mic to promote itself in response to the decoration's own toggle.

An inactive speech surface is inert, including its closed shadow-root controls.
Opacity and host pointer-events alone are insufficient: descendants explicitly
using pointer-events:auto could otherwise intercept Trip Log and dialog-close
taps while the mic surface is invisible. Regression coverage:
`node tests/inactive-mic-hit-testing-browser.cjs`.

Embedded settings never expose their own microphone surface. They use the
parent window's controls and single native full-viewport modal backdrop; the
transparent iframe wrapper and embedded modal host add no second scrim.
Hidden/inactive mic controls reserve no phantom bottom area. Coverage:
`node tests/embedded-audio-mic-browser.cjs`.

The last accepted cosmetic account settings remain available before login, so
the theme, clock colors and display/action layout do not revert to old anonymous
defaults. This best-effort startup cache does not contain authentication or trip
data and cannot turn a storage failure into a failed settings request. Coverage:
`node tests/presentation-startup-browser.cjs` and `node tests/account-settings.mjs`.
