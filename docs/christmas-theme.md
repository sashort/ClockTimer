# Christmas theme

Choose **UI Settings → Visual Settings → Themes → Christmas**. The selection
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
  to the existing animated rig. Running, seated Break and Down poses use the same
  geometry and transitions. Switching themes removes the previous decoration.
- `SeasonalTheme.js`: shared selection, persistence, restoration, dynamic color
  and closed-shadow registration for Default, Halloween and Christmas. Color
  mappings do not rewrite saved user graphical settings or copy layout geometry.

## Approved sound set

`api/audio/christmas.json` is the reproducible source. Complete notification
arrangements render to immutable WAVs at 0.8×, 1× and 1.2×. Their runtime profiles,
window phases and language-independent event references live in
`api/audio/themes/christmas/`. Omitted window/button phases remain silent.

- Trip Start (including Early/Late): three tubular bells with one real sleigh
  hit aligned to each note.
- Resume (including Early/Automatic): approved three-note tubular phrase; the
  final bell's dominant resonance is tuned about 35 cents to align with a strong
  ringing overtone of the first bell. Speech starts with the final main note.
- Resume from Down: approved two-note phrase with the same upper-bell tuning.
- Trip End: C4–B3–A3–G3–F3, at the approved 150 BPM phrasing. Final F3 enters
  at beat 4, with F-major organ accompaniment and aligned recorded sleigh bells.
  Speech starts with that final bell; recording tails are allowed to finish.
- Break/Short Break/Lunch, Down Start, Goal Failed, On/Off/Unchanged, Goal/View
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
in `api/audio/samples/christmas-sources.json`. Tubular-bell provenance is retained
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
