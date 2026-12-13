# Application orchestration

`WMOFCoordinator` is the single application coordinator. `WMOFStateTransactions`
and the `StateTransactions` constructor are compatibility aliases to that same
implementation; there is no second coordinator or transaction queue.

SpeechMenu continues to plan and validate speech commands. ClockTimer owns the
trip model. Storage, recognition workers, renderers and audio are participants.
Their internal buffering does not decide whether an application operation commits.

## Operation lifecycle

Inputs receive monotonically increasing receipt IDs and monotonic start/end
timestamps, plus an ISO wall-clock start time. A bounded, read-only history is
available through `WMOFCoordinator.trace` and live `event` notifications. It records
pointer/keyboard contacts, activations, utterance capture, operations, network and
browser-storage requests, announcements, deferred UI effects and reconciliation.
It does not record typed keys, PINs, passwords, request bodies or audio.

Operation receipts include phase history, source, parent receipt, predecessor
dependency, and execution/settled state revisions. A later mutation waits for its
predecessor to settle. Speech chain steps share one operation and staged writes;
final recognition must release the operation's outstanding result before commit.
Independent read/input actions preserve their existing synchronous/asynchronous
return contract and are traced without waiting behind a mutation.

`defer(key, callback, options)` owns delayed UI work. A new callback for the same
resource supersedes the previous one. Cancellation removes owned callbacks, and
state revision/context guards suppress stale work. Scheduled-trip speech prompts
also wait for operation completion, so they cannot interrupt a collecting command
chain. Mechanical dialog closes use their dialog identity and closing-state guard.
Already settled transactions cannot be reused by late bound callbacks.

## UI lock ownership

Graphical settings has an independent PHP/static entry point (`graphical-settings`)
which uses `GraphicalSettings.js` and the original shared dialog/help templates.
It loads no `app.js`, speech runtime, login or trip workflow. The host supplies
the current appearance and accepts Save through `GraphicalSettingsHost.js`;
Order Filler executes that save through its existing coordinator, while Drop-In
uses its account settings store and updates its viewer. Cancel, Escape and Close
discard the draft, dismiss the containing modal and unload its frame. They never
navigate or initialize the parent. Failed saves remain open for retry.
Desktop and mobile browser checks compare the original dialog geometry, styles,
preview placement and controls against the extracted iframe, including reopening.

Each queued mutation owns one entry in the coordinator's lock map. Nested and
chained steps share their operation's entry. The first entry disables controls;
the final removal enables them according to current application state. Completion,
cancellation and rollback remove only the corresponding entries. Late cleanup
cannot release another operation's lock. `locks`, `lockCount` and `locksChanged`
expose a read-only diagnostic view; `lockStateChanged` fires only at the first
acquisition and final release. Lock receipts retain start/end timing in `trace`.

Controls derive their disabled state from that map, including during restoration;
an older snapshot cannot restore a stale orchestration lock. Cleanup and recovery
failures are recorded while the remaining participants still run and their locks
are released. Removing queued work preserves the surviving predecessor.
Commands-list presentation and speech-start notifications remain independent of
state mutations, allowing dismissal while persistence is pending.
`--commands-close` covers pointer and voice dismissal, unfinished recognition,
overlapping saves, cleanup failure and a single actual disable/enable transition.

## Persistence and recovery

Browser writes are staged until command acceptance. Explicit server rejection
retains the existing snapshot rollback behavior. A confirmed remote write cannot
be undone by restoring an older browser snapshot. A lost response after sending a
mutation is also treated as an uncertain outcome, rather than proof of rejection.

For those cases the coordinator cancels dependent work and invokes its recovery
participants: ClockTimer reads the server's authoritative active-trip state with
a fresh, bounded signal, then the interface derives its controls from that model.
Recovery failure is reported explicitly; it is never described as successful
reconciliation. Summary reads retain their independent request-ID/cancellation
guards and do not own the trip mutation.

## End Trip and transient controls

A stopped timer is immediately inactive even while its start properties remain
available for summary/persistence. Those properties no longer authorize End Trip,
Break or Down. During the pending end operation the existing controls stay visible,
dimmed and disabled, including the summary confirmation buttons. They cannot accept
pointer input. When the operation settles, the interface presents the committed
ready/summary state. Summary cancellation cannot restore a running trip.
Action implementations, including Down and New Trip, read semantic availability
rather than the disabled state that their own pending operation applies to the
buttons. `--interval-actions` covers pointer Break selection, voice confirmation,
Down/resume and one persisted event per accepted interval.
"Break Start" opens the type chooser; a break type followed by OK starts it.
"Break End" is the shared end command for every break type.
Down also permits the break chooser through its Break button or Break Start.
Choosing a type leaves Down active until OK; cancellation preserves Down.
Acceptance ends Down and starts the selected break in the same operation.
Event flushes run sequentially so the composite transition sends each event once.
`--down-break` covers every type with pointer, separate spoken commands, complete
chains and incremental chains, including finite grammar projection from Down.

## Verification

The user-defined speech contract is: one acoustic utterance can contain separate
commands, related chains, and intervening commands. A fully formed command with
no legal continuation executes and settles immediately. The command-processing
stream then ends, while the acoustic utterance ID, captured PCM and Vosk overlap
buffer remain alive. Future planning waits for the operation to settle. Valid
chain context survives unrelated commands, such as Ready At → Sync On → Standard
Time; a malformed Ready At earns no context for its dependent Standard Time.

Leading junk is excluded from the consumed command head, including in decoder
finals and Vosk vocabulary routing. Revised noise cannot cancel or repeat that
head. Malformed intermediate segments are omitted. An invalid final suffix
cannot revert prior completed commands. Typed continuations fail immediately
when known vocabulary proves them malformed; opaque patterns remain conservative.
Detected silence gives an unfinished segment at most 350 ms to continue. A valid
collector settles at that boundary; an incomplete one is discarded. Resuming
speech cancels the deadline. The decoder's finite vocabulary is not used to
claim that an unbounded application value parser has no possible continuation.

The numeric voice-login surface accepts only an atomic four-digit code followed
by OK, or Cancel. Standalone digits/OK cannot edit credentials or advance login;
five-digit runs cannot be recovered as a four-digit suffix. Pointer login entry
retains its existing behavior. `--voice-code` verifies these rules in the app.
`--voice-code-adapter` also drives the actual Vosk adapter through consecutive ID
and PIN confirmations. After digit four its decoder vocabulary contains only OK
and Cancel forms. Unsupported words from the wider pre-switch vocabulary are
not carried into the confirmation stage; overlap audio is re-decoded there.
Terminal literal text remains seeded until consumed, so a new partial for the
PIN cannot erase the preceding ID's OK. An unrelated word such as "day" cannot
confirm a code.

SpeechMenu rejects an invalid final/only segment immediately and aborts that
utterance's decoder without stopping microphone recognition for later utterances.
Late decoder results cannot revive a rejected utterance. Malformed middle segments
can be skipped at an explicit command boundary in the available context; skipped
words remain part of the consumed transcript. A malformed state-changing command
does not grant its projected context to the next segment. Interim values remain
revisable. Execution/persistence failures retain coordinator cancellation and
recovery semantics rather than being treated as harmless recognition noise.
Run `node tests/speech-failfast.mjs` for the focused segment regressions.

Run `node tests/application-coordinator.mjs`,
`node tests/async-command-lifecycle.mjs`, and
`node tests/app-state-transactions.mjs --coordinator-end-trip`.
The app regression delays the stop response, verifies visible disabled controls,
attempts duplicate input, dismisses the completed summary, and cancels a speech
operation after the server acknowledges its trip end. Both CI and the Lightsail
deployment gate run these checks alongside storage/clock and Vosk regressions.

## Connection and local storage recovery

`ClockTimer.networkStatus` describes API reachability, separately from `connected` (an authenticated session) and `authenticationRequired`. A local database error, HTTP 401, invalid CSRF token or reachable server rejection must not display an offline cloud. Failed transport and unresponsive API requests mark the API offline; requests have a 15-second deadline.

After a signed-in tab loses contact, Order Filler retries every 15 seconds even with no pending trips. The browser online event and a manual cloud press can also retry. Overlapping session probes coalesce. A surviving cookie session obtains a current CSRF token and syncs queued work. A confirmed 401 pauses for login; invalid CSRF alone refreshes the cookie session without prompting. Explicit logout/account changes invalidate stale requests, so late replies cannot reconnect the old identity. Interaction locks delay background work rather than terminating recovery.

Permanent command rejections pause automatic resubmission, retain the queue and show the server error with an explicit Retry control. Storage initialization and legacy migration can retry after failure without reloading. Failure to read a recovery queue does not prevent online actions, and the unread queue is never overwritten; it is merged and uploaded when reading succeeds. Queue ownership and idempotency tokens continue to isolate accounts and prevent duplicate uploads. Memory-only warnings describe durability rather than network status.

Focused checks: `tests/automatic-reconnect-browser.cjs`, `tests/storage-open-failure-browser.cjs`, `tests/async-persistence.mjs`, `tests/offline-trip-buffer.mjs` and the existing offline handoff/recovery browser tests.
