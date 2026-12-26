# Compact Bar header

CompactHeader.js is a presentation of the existing ClockTimer goal and summary snapshots.
It runs only when Action Display is Compact and Percentage Display is Bar.
Other layouts retain their existing readouts and action paths.

- Idle Trip shows No Trip.
- Idle Aggregate and Auto show the selected aggregate's actual percentage and
  Banked/Over By balance. This includes Auto with a saved Trip lock.
- Productive trips show the selected goal readout and a fixed Standard remaining
  readout. Auto shows Trip and Aggregate, ordered by signed remaining time
  regardless of the shared Actual/Remaining/End display setting.
- Locks follow goal identity when the readouts reorder. They do not change sorting.
- The next unexpired goal uses the current theme's interval background and border.
  Expired goals retain their lock indicators without the next-goal styling.
- Break, Lunch, Short Break and Down add an interval row during a productive trip.
  Break-only sessions use one interval row.
- Existing CompactActions timers and pending break previews are temporarily
  reparented, keeping their countdown, buffer wings and attention frame.
  Leaving Compact Bar restores their original DOM positions.
- Scheduled trips use the productive-trip layout with zero Actual until start.
- Primary readout taps use the existing time-mode action; the existing End Time
  long press remains available. Standard uses the existing Standard goal editor.
- Row height changes and readout reorder/appearance use short transitions.
  Reduced motion disables these transitions.

The component does not configure goals, calculate percentages or persist its own
settings. GoalGrid and ClockTimer remain the source of accounting, sync, locks,
bounding and end-time calculations. Scoped CSS inherits the active theme palette.

Run `node scripts/build-pages.cjs` after changing the template asset includes.
The focused browser coverage is `node tests/compact-header-browser.cjs`;
`tests/next-goal-countdown-browser.cjs` also covers the replacement of the old
extra running-goal countdown row while preserving its Full-mode behavior.

Login restores the account range and accounting preferences before requesting its totals.
A 6 px gap separates the hamburger/header row from Compact Bar's first readout.
Goal bar time labels show live Actual, Remaining or End values, preserving marker positions.
The login regression covers all supported Full/Compact and Classic/Bar/Grid combinations:
`node tests/compact-header-login-browser.cjs`. Live readouts are covered by
`node tests/goal-bar-live-times-browser.cjs`.

The explicit Trip goal is saved as `wmof.clock.tripGoal` in the signed-in account's
Order Filler settings (default 100%). Auto and Trip use this same user goal.
Sync, inferred targets and temporary End Time targets do not replace it.
Settings restoration uses `configure(values,{goalSource:'settings'})` so loading a
saved user goal preserves Sync and is not treated as a new user edit.
