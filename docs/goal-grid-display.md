# Goal grid display

Choose **Grid** under UI Settings → Visual Settings → Layout. Grid shares the
Classic header and full action buttons. The previous action-layout preference is
retained and restored when leaving Grid. The clock fits the remaining space.

The heading and active Standard row form one enclosed header block. Standard
animates into that block only while a trip is active and collapses when it ends;
canceling the next-trip numberpad leaves it hidden. Standard duration
opens its existing numberpad. Other rows are Trip and the explicitly selected
aggregate. Its plain label follows the selection made in the top mode control,
which retains Auto, locking and Goal Bounding. Target buttons edit the configured goal. The Trip target readout follows Sync
and bounding; aggregate targets show the configured aggregate goal. Percentages use ceilings. Week labels use the fiscal
week number without settings-only brackets.

Goal displays use whole-percent ceilings throughout the Grid, header, goal bar,
goal details and goal numberpad. Internal manual End Time projections retain their
precision so an aggregate and Trip derived from the same deadline show the same
End Time; display rounding must not move that deadline. Actual performance
percentages retain their existing formatting.

Rows sort by signed remaining milliseconds, never by the formatted text. Negative
rows share one enclosed region, zero/positive rows another. Unavailable values
sort last. Standard remains in the header. All ordinary rows share the same theme
colors. A gold divider and gaps distinguish the two regions. The selected goal
has an accent edge; no red/green sign-dependent fills are used.

The last column heading cycles Remaining → Actual Time → End Time through the
existing action. Row order stays based on remaining time. Outside a trip, Remaining
shows Banked or Over By with the aggregate balance as an absolute value. The Standard row is hidden and the Trip readout is unavailable until a new trip
starts. With no contributing trips, bank readouts show dashes in every display
mode; numeric accounting totals retain zero as their empty-set identity. Actual Time shows the
aggregate counted time; an idle End Time is unavailable.

`ClockTimer.getGoalGridSnapshot()` uses existing goal-requirement/summary paths,
including Sync, Auto ignoring Sync, bounding, early-start credit, breaks, Down,
pending-Down preferences and historical range. It does not mutate the active mode
or create additional aggregate fetches per tick. The grid Sync control uses the
existing Sync action and is inactive during Auto.

`GoalGrid.js` owns keyed rows and groups. Stable ticks update text without replacing
rows. Crossing zero or changing row order uses FLIP motion; group enclosures and
the divider resize/move/fade. Reduced motion skips animations. The warning banner
retains its header row above Classic actions. On constrained screens, the clock
shrinks first and the grid can scroll rather than overlap the microphone bar.
The centered clock uses at most 78% of the available width, capped at 420px,
leaving quiet space on both sides; available height can reduce it further.
Grid keeps the clock time, hands and rings visible during Down Time, including
when the inherited action layout is Full.

Validation: `node tests/goal-grid-browser.cjs`. Working previews:
`node scripts/render-goal-grid-previews.cjs`.

Winged break/lunch actions use the timer attention foreground against their dark
surface. The black text rule for gold Grid actions excludes these timer surfaces.
`node tests/break-timer-contrast-browser.cjs` checks actual text fill contrast
across themes, display/action layouts, and the To/From and main break phases.

The editable Standard duration aligns with the right edge of the Target column;
its remaining readout shares the same last-column alignment as the other rows.

Sync appears only in Trip mode, immediately to the right of the Trip target.
It uses the shared Sync runtime states, overlays and animations; the selected
aggregate target remains editable and updates the synchronized Trip requirement.

The docked Grid Trip Log launcher uses a 52px row with 24px text. Opening and
closing interpolate its text size into the log header and back; the header
height keeps its controls inside its bounds. Auto ties highlight exactly one
row using the engine priority Aggregate, Trip, Standard (unless overridden).
Validation and recordings: `node tests/grid-trip-log-motion-browser.cjs`.

The Grid aggregate name is a plain label. Aggregate selection is handled by
the top mode control; the label and target follow that selection.

In End Time mode, the active Trip row time is an underlined button. Its numberpad
starts from the Trip deadline, even if another goal is selected. Confirming
recalculates the Trip goal and the projected aggregate target when that row is
visible and editable. Trip-mode Sync is turned off and persisted on confirmation;
cancel leaves both goals and Sync unchanged. Remaining and Actual Time remain
read-only. Validation: `node tests/grid-end-time-editor-browser.cjs`.

Confirming End Time temporarily suspends Goal Bounding without overwriting its
saved preference. A normal goal-percentage edit, switching back to Sync, or trip
end restores Bounding if it had been on. Expiration of the deadline alone keeps
it suspended until one of those actions. Turning Bounding on/off explicitly
replaces the temporary suspension with that user choice.
