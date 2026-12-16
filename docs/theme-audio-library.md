# Theme audio library

Product event sounds use `WMOFAudio.playSound`, which resolves a WAV from the active theme and selected instrument/speed. `startSong` remains the score/instrument renderer for development and offline asset generation. Held interaction tones remain live, with immediate attack and release; they are not WAV loops.

## Server files

- `api/audio/themes/default/`, `api/audio/themes/halloween/`, and `api/audio/themes/christmas/` contain `catalog.json`, lazy instrument profiles, `windows.json`, and `events.json`.
- `api/audio/instruments/library.json` contains shared synthesis/sample definitions. `instruments/interactions.json` contains shared held-tone presets. Theme configuration references instruments by ID.
- `api/audio/instruments/selection.json` defines the real instruments offered in Audio Settings; the builder produces `instruments/catalog.json` for the selector. Whole recordings and song-specific aliases are not choices. Themes use their authored instrumentation: the selector is disabled while a theme is active, and its saved choice is restored for Default.
- `api/audio/scores/` holds arrangements; `mixes/` holds mix settings and notes; `cues/` holds individual cue definitions; `sample-libraries/` holds sample provenance and mappings. `recordings/manifest.json` identifies complete recordings, whose definitions are generated into `recordings/library.json` rather than the instrument library. The base playback catalog retains those IDs for authored score compatibility.
- `api/audio/wav/<content-hash>.wav` contains immutable complete-cue recordings. Browsers fetch/decode on demand and reuse buffers; idle decoded buffers are evicted. Apache serves hashed WAVs with a one-year immutable cache policy. These static requests do not synthesize audio or query the database.

## Windows and controls

`windows.json` is version 1 with a `windows` object keyed by stable window ID. A dialog uses `data-audio-window`, falling back to its DOM ID. The main surface uses `main` for button configuration. Omitted windows, phases, and controls are silent.

Each window may specify `opening`, `sustained`, and `closing`. A phase references either `{ "cue": "keypad-open" }` or `{ "instrument": "keypad-dial-tone" }`. Opening plays once, sustained begins after opening, and closing normally stops opening/sustain before its own cue. An opening cue can set `finishOnClose: true` to let an already-playing recording decay naturally after closure; Halloween's numberpad bell uses this option. Pending preparation is still canceled on closure, sustained/key tones still stop immediately, and closing never starts the old window's sustain. Theme changes, global cancellation, and page departure also stop detached opening tails.

`controls.buttons` maps `data-audio-control`, DOM ID, or `data-action` to optional `press`, `release`, and `click` phases. A held phase sets `hold: true`; release/cancel stops it. Complete cues are one-shot. Both phases may be defined deliberately, but do not configure press and click for the same cue unless two plays are intended.

The keypad's `controls.press` declares its shared live instrument and positional mapping. Default preserves original DTMF, including the quiet 350/440 Hz window sustain. Halloween plays a D4 tubular-bell WAV, has no sustained drone, and maps rows to D-minor arpeggios D2/F2/A2 through D5/F5/A5. Clear and Reset share the bottom-left pitch; Zero and OK complete the fourth row. Notes sustain while held and release using the pulse envelope. Halloween sets `pulseGain` to 0.74 (about 5.3 dB above the previous 0.4); all twelve keys meet the opening bell's maximum 50 ms RMS level in offline renders and retain peak headroom. `tests/halloween-keypad-levels.cjs` verifies those levels without changing Default DTMF.

## Events and language

`events.json` is version 1 with an `events` object. Each event declares `sound` (a cue ID, or `null` for silence) and may declare `speech` references by phase, for example `"summary": "announcements.trip-started.summary"`. The optional `templates` map references other language-template paths. It contains no translated prose. The existing language system supplies wording, locale fallback, placeholders, and speech options. Computed values remain parameters, not theme-specific text.

Both themes use the same semantic speech queue. Recorded-cue handles expose the musical speech handoff separately from the full recorded tail; Halloween Start uses only the original first long Part III opening string chord, with its full natural release. Speech begins one second after the chord starts at every playback speed, without additional queue padding. Halloween End uses the former Start arrangement and retains its two-second speech mark. Audio activation starts before asynchronous catalog loading. Failed or timed-out sound preparation is reported to the queue so speech can proceed; Android device behavior must still be verified on the user's phone.

## Build and deployment

Run `node scripts/build-wav-catalogs.cjs`, then `node scripts/render-wav-library.cjs`, then `node scripts/verify-wav-library.cjs`. Rendering uses the development engine in an OfflineAudioContext, preserves authored arrangements, and deduplicates aliases. Each supported instrument/speed has a recording; full-song WAVs retain their existing recordings and seeking. Complete recordings remain available to authored arrangements but cannot be selected as a global instrument.

CI renders four independent cached shards, tests the complete merged library, and stages the immutable files on the server before activating the new application code. New themes use the same contracts. Source arrangements remain in the development catalogs; theme catalogs describe recorded runtime playback.

## Automatic resume

`trip-resumed-automatically` is the shared event for all themes. The approved
Default and Halloween arrangements are authored in
`api/audio/scores/auto-resume-cues.json`. Default keeps the three rising
Cinematic Pulse Bass pitches with a longer final note; Halloween uses its own
rising pulse line with the existing resume horns and strings. Theme builders
apply those scores to the existing semantic cue ID and generate WAV recordings
for supported speeds/instrument profiles. Future themes inherit Default's cue
unless they author a theme-specific arrangement for that same event. The cue is
followed by the localized break-ended/automatic-resume speech. Trip Start and
manual Resume mappings retain their existing arrangements.

## Christmas

The approved Christmas arrangements, dynamic layered keypad, event mappings,
recording provenance and validation are documented in [christmas-theme.md](christmas-theme.md).
