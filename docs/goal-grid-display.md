# Goal grid display

Choose **Grid** under UI Settings → Visual Settings → Layout. Grid shares the
Classic header and full action buttons. The previous action-layout preference is
retained and restored when leaving Grid. The clock fits the remaining space.

The heading and Standard row form one enclosed header block. Standard duration
opens its existing numberpad. Other rows are Trip and the explicitly selected
aggregate; the aggregate label selects Day, Week, Money, Month, Year or Custom
without changing the active percent mode. The normal top mode selector retains
Auto, locking and Goal Bounding. Target buttons edit the configured goal. The Trip target readout follows Sync
and bounding; aggregate targets show the configured aggregate goal. Percentages use ceilings. Week labels use the fiscal
week number without settings-only brackets.

Rows sort by signed remaining milliseconds, never by the formatted text. Negative
rows share one enclosed region, zero/positive rows another. Unavailable values
sort last. Standard remains in the header. All ordinary rows share the same theme
colors. A gold divider and gaps distinguish the two regions. The selected goal
has an accent edge; no red/green sign-dependent fills are used.

The last column heading cycles Remaining → Actual Time → End Time through the
existing action. Row order stays based on remaining time. Outside a trip, Remaining
shows Banked or Over By with the aggregate balance as an absolute value. Standard
and Trip readouts are unavailable until a new trip starts. Actual Time shows the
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

Validation: `node tests/goal-grid-browser.cjs`. Working previews:
`node scripts/render-goal-grid-previews.cjs`.
