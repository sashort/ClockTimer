# Down Time review and Trip Log

Trip Log interval brackets have a two-position switch with the Down icon in its
thumb. Off is Pending and shows recorded time. On is finalized: the thumb uses
the surplus, deficit or neutral Down color, and the label shows Approved /
Recorded (one duration followed by a check mark when equal). A zero approval is still finalized.
Switching off stores `retainedApprovedTime` in interval metadata, clears the
active approved amount, and returns the interval to Pending. This retained
amount has no accounting effect. Both positions follow the existing tri-state
view and calculation policy. Switching on first opens the numberpad with the
recorded duration; when a retained value exists, a dialog first offers Recorded
or Retained Approved. Only numberpad OK applies approval; Cancel changes nothing.
While on, tapping the approved duration opens the numberpad directly with the
current approved amount. OK updates approval, the displayed ratio and its
surplus/deficit color; Cancel leaves it unchanged. While off, the recorded
duration retains its single/double-tap editor gestures.

Down intervals have Pending, Approved or Unapproved status. New intervals and
new timeline entries start Pending. Entering an approved duration sets Approved
(including an explicit zero). Clearing that duration asks for Pending or
Unapproved; cancelling leaves the previous state intact.

The account setting `wmof.clock.includePendingDownTime` defaults on. Its menu
label is **Show Pending Down Time**, shared by the hamburger menu and Trip Log.
Both surfaces read and write the same preference; it controls display and accounting together. It applies to all Pending intervals, both
earlier intervals and the current open interval, and to aggregate projections.
It never changes an interval's review status. Approved uses the entered amount;
Unapproved counts as work. Physical Down state, controls and avatar do not
change when the master is toggled. Elapsed/Remaining tick while open Pending is
counted as work; End Time remains fixed until its normal target expiry. With
Pending deducted, productive time freezes and the projected End Time advances.

Stored counted totals always use Pending deducted, regardless of the viewing
policy. GET `api/trips/?includePendingDownTime=false` reconstructs the read
projection using the already-batched event data; it does not update the trip.
The same policy is applied to cached/offline trips. Snapshots carry the policy.
No database column is required: approval state uses the existing interval audit
metadata and approval-change events.

Down Time Details is a separate, always-expanded dialog. It shows Applied
(Approved + Pending) when Pending is deducted, otherwise Approved, followed by
Pending, Approved, Unapproved and Logged with millisecond precision. Category
shortcuts choose the smallest ordinary filter combination that contains every
contributor. Any changed settings are briefly highlighted before returning to
the log. Trip Log Settings and Down Time Details are mutually exclusive.

The enclosed **Down Time Filter** lives above the breakdown in Down Time
Details, not in Trip Log Settings. Its funnel button enables **Down Time Only**.
When enabled, Pending and Finalized halves select visible trips. Pending also
controls whether Pending time is deducted; Finalized affects presentation only.
A mixed trip matches either half. When the filter is off, the halves are replaced
by **Deduct Pending Down Time**, backed by the same Pending calculation setting.
The layout transitions for 240 ms and respects reduced motion.

There are five valid layouts: Down-only with both halves, Pending only, or
Finalized only; and unrestricted visibility with deduction on or off. Clearing
the last selected half exits Down-only. Re-enabling an empty selection enables
Finalized without changing Pending accounting. Finalized visibility is retained
under `wmof.clock.tripLogView.finalizedVisible`. No temporary Auto-on states,
override badges, or duplicate checkboxes are used. The existing master preference
remains compatible with the menu and all aggregate calculations.

Visibility filters retain all source trips in aggregate totals and trip counts.
Hidden-only days remain visible with a hidden-trip notice. Pending changes update
the main clock, goal bar, aggregate projections, and editor through the shared
calculation policy. Date, production and Adjusted-only settings continue to define
the selected dataset. When a range has no Down Time, its Down button is hidden.

The completed summary's last-trip percentage opens the same official percentage
editor as Trip Log, including Clear and the optional derived Official Start.
The last-trip elapsed display uses `(Standard + original allowance credit) /
(official percent / 100)`. Clearing restores its calculated value. This is an
accounting display; factual boundaries and durations are never rewritten.
An official zero percent has no finite equivalent elapsed duration and displays
an unavailable elapsed value.

Regression coverage: `pending-down-master.mjs`, `pending-down-accounting.php`,
`pending-down-master-browser.cjs`, `down-approval-editor.mjs`,
`trip-log-down-filters-browser.cjs`, `summary-official-percent-browser.cjs`.
