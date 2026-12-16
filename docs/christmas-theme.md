# Christmas theme

Choose **UI Settings → Themes → Christmas**. The selection
uses the existing account-scoped `wmof.clock.theme` preference. Christmas and
Halloween are mutually exclusive; unchecking the active theme selects Default.
A failed save restores the previous theme. Default's existing October 31
fallback is retained; Christmas requires an explicit selection. Embedded settings
and Drop In inherit the effective theme, including an explicit Default choice.

## Appearance

- `styles/christmas/index.css`: evergreen surfaces, cranberry markers, warm gold
  accents, cream text, temporary clock/ledger semantic colors and Down controls.
- `styles/christmas/ChristmasTheme.js`: legacy-color mapping and closed-shadow
  component rules. The wreath uses the clock face's center, follows its render-box
  sizing with ResizeObserver, and reserves 36px of ornament space in the main
  clock region. When the available region cannot fit the decoration, it hides
  rather than clipping into controls. It adds no layout animation or timer loop.
- `styles/christmas/SantaAvatar.js`: Santa rides a sleigh behind five visible reindeer (four side-profile pairs plus red-nosed Rudolph) during active work. Breaks use a red-and-gold throne; the hat slouches toward his back. Down Time uses a green, frowning Grinch in a
  Santa coat and hat; resuming restores Santa. The shared rig retains sitting/standing transitions. Active-to-Down sends the team left while Santa tumbles and morphs into the Grinch; resuming brings the sleigh back while he morphs and boards. Down-to-Break morphs directly to Santa and the throne. Reduced motion skips these effects. Switching themes removes the previous decoration. The character
  and goal bar remain colored above Down mode's grayscale veil.
- `SeasonalTheme.js`: shared selection, persistence, restoration, dynamic color
  and closed-shadow registration for Default, Halloween and Christmas. Color
  mappings do not rewrite saved user graphical settings or copy layout geometry.

## Approved sound set

`api/audio/christmas.json` is the reproducible source. Complete notification
arrangements render to immutable WAVs at 0.8×, 1× and 1.2×. Their runtime profiles,
window phases and language-independent event references live in
`api/audio/themes/christmas/`. Omitted window/button phases remain silent.

- Trip Start (including Early/Late): no separate chime. The keypad ending supplies the musical transition for automatic starts; speech begins 250 ms afterward, plus the ordinary speech margin. The three-shake recording remains available for numberpad openings.
- Resume (including Early/Automatic): approved three-note tubular phrase; the
  final bell's dominant resonance is tuned about 35 cents to align with a strong
  ringing overtone of the first bell. Speech starts with the final main note.
- Down Time Start and Resume from Down: the same approved six-note sampled
  clarinet/flute/oboe figure with sampled plucked bass and quiet closed hi-hat.
  Phrasing follows the reference audition; the backing instrument identification
  remains an approximation. No Cinematic Pulse Bass is layered into this cue.
  Speech starts after the six-note lead phrase; recorded tails finish naturally.
- Trip End: a C-major Cinematic Pulse Bass run (C3–D3–E3–F3) uses four sixteenth notes on the shared 110 BPM grid,
  with the bells entering on the next beat.
  Tubular bells play C5–B4–A4–G4 (transposed to C major) with quarter / dotted-eighth / sixteenth /
  dotted-quarter phrasing at 110 BPM, checked against the printed Antioch score:
  https://www.haolingsheng.com/assets/scores/joy-to-the-world/joy-to-the-world.pdf
  The carol-only bell patch is calibrated from its measured dominant sixth partial
  (1535.42 Hz), rather than assuming the labelled C4 recording is exactly in tune.
  Single pulse-bass notes mirror the four bell pitches and written durations
  exactly, two octaves below them (C3–B2–A2–G2), then continue F2–E2–D2–C2
  for the rest of the opening phrase. The bells retain only their first four notes.
  Steady eighth-note sleigh shakes continue throughout the bass continuation,
  through beat 8.5, then decay naturally. Speech waits until the entire ending recording finishes, including the final pulse-bass note, fading bells and sleigh-bell tails. All bells begin fading together at beat 4 and continue fading through the
  bass continuation, reaching silence with the final bass release. Release sync
  preserves that shared ending at every playback speed.
- Break/Short Break/Lunch, Goal Failed, On/Off/Unchanged, Goal/View
  changes, incoming message, time reference, speech rejected, lunch clock-in/out
  and numberpad opening: approved cue family in the authored profile.
- Numberpad opens with the same three recorded sleigh shakes as Trip Start.
  Presses use six recorded VCSL glockenspiel samples with a softer sleigh-bell
  layer. The four rows use D/F/A in octaves 4 through 7. The approved original audition uses the source written-pitch mapping; its high 0/OK register is retained by request. The provenance manifest also records measured sounding fundamentals. Buffer voices release when the key is released
  or canceled; no synthesized bass is layered into the Christmas keypad.
- Twelve lightweight vector snowflakes form a transparent, touch-through overlay
  above the app and its dialogs. A frosted perimeter frames the screen; inset
  highlights frost dialog and popup edges. The overlay is removed outside
  Christmas, is not duplicated inside embedded settings, and snowfall stops
  for reduced motion. No continuous canvas render loop or backdrop blur is used.
- Every Christmas timer-outline stop contrasts with its fill; gold/cream stops
  avoid the generic recoloring that previously made the base blend into green.
- Theme saves keep the user's choice while earlier queued account saves finish.
  An actual rejected theme save still rolls back to the accepted preference.


`HalloweenAudio.js` retains its compatibility name but reads the active seasonal
window configuration. Default still uses its original dual tones. A separate
`SeasonalSoundOwnership.js` tracks runtime WAV handles so theme changes cancel
old recorded cues without changing the offline renderer or speech queue.

Real sleigh recordings are VCSL CC0 assets; exact sources and SHA256 values are
in `api/audio/samples/christmas-sources.json`. The Down Time woodwind, bass,
flute and percussion sample sources and hashes are listed in
`api/audio/samples/christmas-down-sources.json`. Tubular-bell provenance is retained
in the source instrument sample definitions. Song-development auditions and the
shelved Easter egg are not installed as Christmas cues.

## Validation

`tests/christmas-audio-config.mjs` checks semantic mappings, the exact approved
ending/resume variants, sample existence, keypad layers and speech handoffs.
`tests/christmas-theme-browser.cjs` checks persisted/exclusive selection, 12
responsive layout combinations, wreath center/bounds, Santa poses, numberpad and
Voicepad, microphone colors, live layered key release, theme restoration,
embedded settings and Drop In. Existing Halloween and Default tests remain in
place. Build/render/verify the WAV library using `scripts/build-wav-catalogs.cjs`,
`scripts/render-wav-library.cjs`, and `scripts/verify-wav-library.cjs`.

CI resumes unchanged successful browser commands after standalone test fixes.
It traces test dependencies and reruns affected commands; application, shared
fixture and setup changes still invalidate reuse.

Trip-end speech begins 400 ms before the musical end, plus the ordinary speech
padding (500 ms earlier than VBIPGY). It overlaps the quiet release rather than waiting for the WAV to reach
silence (the authored 110 BPM recording is about 31 dB below peak at five seconds).
Christmas keypad glockenspiel is boosted by about 8 dB with the sleigh layer
unchanged. Christmas OK uses the silent control entry in `windows.json`; Default retains its original dual tone.
The active sleigh team drifts gently sideways and vertically; staggered reindeer
bounds and a slower sleigh float preserve independent entry/exit transitions.
Reduced motion suppresses flight and limb animation.

The approved warm ensemble recording opens Christmas trip Standard Time numberpads, including new-trip duration entry and Trip Editor fields. Scheduled Start uses the three-shake opening. It preserves
its medium held ending, prominent muted brass and woodblock triplets, reduced
upper woodwinds, stronger lower strings/bass, and light room ambience. It is a
fixed authored WAV; key presses remain dynamic sampled glockenspiel. Down Time
approval pads and other fields use the original three sleigh-bell shakes via
`windows.numberpad.opening`. Window audio receives the
editor source and retains it across theme changes. Both openings finish their
natural tails after close. The approved audio hash and sample provenance are in
`api/audio/samples/christmas-keypad-ensemble-sources.json`.

## Numberpad opening and key updates

Trip Standard Time numberpads use the approved ensemble, configured by `openingBySource`, including new-trip entry and existing-trip edits. Scheduled Start uses three short sleigh-bell shakes. All other Christmas numberpads use the three-shake cue. Window audio retains the editor source during a theme change.

Christmas numberpads play the approved 20-event Sugar Plum opening sequence from `controls.press.sequence`, including complete celesta chords. The first three to five accepted numeric or AM/PM presses establish the tempo by matching the score's unequal beat spacing. Stable taps start automatic playback after three presses; less consistent taps use up to five and a median estimate bounded to 40–240 BPM. The remaining events are scheduled on the Web Audio clock, complete once, and do not loop. Further input does not duplicate notes or restart the phrase. A new pad starts a new sequence. OK, Cancel, closing, switching to voice, or changing themes releases/cancels remaining voices. Clear/Reset stays silent. During new-trip duration entry it cancels the old audio and finish callback, then rearms a fresh sequence from the first tap; other fields retain their previous sequence behavior. These remain dynamic sampled glockenspiel voices, with chord gain divided by the square root of its note count and no sleigh layer. Down Time approval pads retain the positional glockenspiel/sleigh mapping through `excludedSources`.

`docs/christmas-keypad-score.json` records the engraved/MusicXML/MIDI cross-check, including the corrected F-natural in bar 6. All 20 chord groups and their score onsets agree with the independent MIDI after the celesta octave offset. Those onsets are mirrored in the theme's `sequence.beats`, with `endBeat` defining the final release. Tempo/session state is transient and needs no browser storage. `tests/christmas-keypad-tempo.mjs` verifies timing, cancellation and exceptions; the browser cue test renders the full automatic phrase with real glockenspiel samples.

For new-trip duration entry only, `tripEnding` appends the next woodwind's first five notes (bass clarinet, bars 8–9, E3–D3–C3–B2–Bb2 concert pitch). The existing 20 celesta chord events retain their full releases. On the final added note, a valid value uses the existing confirmation action. For a return to the main UI, the pad closes immediately at note onset, before awaiting trip preparation; its value and session remain available until confirmation finishes. Failed preparation reopens the pad with the entered value intact. Upload runs in the background. Future scheduled starts return to their settings window through the existing confirmation flow. Invalid values and disabled early-Down starts leave the pad open. Old callbacks cannot confirm after Clear/Reset, Cancel, voice switching or a theme change. The final note rings out naturally beneath the main UI.

The visual close happens directly in the audio callback, before entering the
action wrapper's transaction capture/queue. Foreground confirmation yields a
rendering opportunity before that work starts; hiding the document does not
leave confirmation waiting indefinitely for an animation frame. Storage and
transaction preparation therefore cannot keep the pad over the final note.
The keypad browser regression holds the transaction before execution and also
runs with both IndexedDB opening and localStorage writes failing with quota
errors. Pixel recordings separately verify the visible composited handoff.

The five-note new-trip ending uses recorded bass clarinet samples from the University of Iowa Electronic Music Studios (Christine Bellomy, August 3, 1998). `tripEnding.layers` selects this instrument independently from the glockenspiel opening. Each note retains its natural attack and uses its measured root frequency for tuning. Source links, sample hashes and processing notes are stored with the instrument definition.

The Themes menu is a single radio group: Default first, then Halloween and Christmas. Selecting Default explicitly restores normal visuals and audio. Selecting an already checked theme does not clear it. All theme radios temporarily disable during a preference save and restore the accepted selection if saving fails.

## Resize animation effects

`ResizeState.js` exposes `WMOFResizeState.begin(element)` (returns an idempotent completion callback) and `track(animation)`. Geometry transitions and hamburger size animations mark their target and the document root with `data-resizing="true"`. Layout switching owns a marker through its entire queued transition. Overlapping owners keep the marker until the last finishes; completed/canceled animations and removed CSS transition targets release it. The attribute is removed when idle. Unrelated transform-only effects do not mark a resize.

Snow holds its existing animation phase while a resize is active and resumes afterward, without destroying or restarting particles. Frost stays visible on a paint-contained layer. `frost-edges.webp` is an 800×1200 cached rendering of the approved `frost-edges.svg`, embedded in the seasonal stylesheet so copies and preview documents retain the image. The source SVG remains available for editing; resizing surfaces scales cached pixels rather than rerasterizing its thousands of paths.
