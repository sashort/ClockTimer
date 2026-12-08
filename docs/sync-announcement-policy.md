# Sync and Goal Bounding announcements

Sync on/off confirmation is emitted by an explicit pointer or voice setting
action. Asking for Sync status, or requesting the value already in effect, keeps
the normal requested-status/unchanged response. An unavailable explicit attempt
still explains that it could not apply. Goal Bounding follows the same rule and
may include the resulting new Trip goal when that user change affects it.

Being below the Sync floor must never append a Bounding setting announcement to
another message. Goal edits retain the explicit goal-change feedback that owns
them. Runtime recalculation, trip start/end, Down/break transitions, background
refresh, and connectivity changes update Sync visuals and its baseline silently.
They must not queue Sync on/off or Bounding status, including while Trip Summary
is visible. Down, resume, completion, and connection announcements retain their
own separate semantic cues and speech.
