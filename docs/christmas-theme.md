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
- `styles/christmas/SantaAvatar.js`: red coat, hat, beard, belt and boots attached
  to the existing animated rig. Down Time uses a green, frowning Grinch in a
  Santa coat and hat; resuming restores Santa. The rig geometry and transitions
  are shared. Switching themes removes the previous decoration. The character
  and goal bar remain colored above Down mode's grayscale veil.
- `SeasonalTheme.js`: shared selection, persistence, restoration, dynamic color
  and closed-shadow registration for Default, Halloween and Christmas. Color
  mappings do not rewrite saved user graphical settings or copy layout geometry.

## Approved sound set

`api/audio/christmas.json` is the reproducible source. Complete notification
arrangements render to immutable WAVs at 0.8×, 1× and 1.2×. Their runtime profiles,
window phases and language-independent event references live in
`api/audio/themes/christmas/`. Omitted window/button phases remain silent.

- Trip Start (including Early/Late): three recorded sleigh-bell shakes.
  Speech starts with the third shake; the recording tails finish naturally.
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
  through beat 8.5, then decay naturally. Speech starts on the fourth tubular bell. All bells begin fading together at beat 4 and continue fading through the
  bass continuation, reaching silence with the final bass release. Release sync
  preserves that shared ending at every playback speed.
- Break/Short Break/Lunch, Goal Failed, On/Off/Unchanged, Goal/View
  changes, incoming message, time reference, speech rejected, lunch clock-in/out
  and numberpad opening: approved cue family in the authored profile.
- Numberpad: the **original Cinematic Pulse Bass**, not Robot Pulse, with a
  recorded tubular-bell layer and a real sleigh-bell hit per press. Four physical
  rows use D/F/A in octaves 2 through 5, including Clear/Reset and OK. Bell register
  uses rows 4/4/5/5. Held oscillators and sampled layers release together when the
  key is released or canceled. A shared 0.85 gain keeps every layered key below
  clipping at maximum volume. Only the nearest bell recordings and two sleigh
  variants are decoded for keypad warmup; repeat taps reuse those buffers.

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
