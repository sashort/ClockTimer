# Mobile keyboard

Open **Keyboard** from the WMOF home page, signed in or signed out. The landscape
layout contains two stacked C-to-C octave rows. The upper row is one octave higher;
the −/+ controls shift both rows together (lower octave 0–6). The native instrument
selector uses the shared curated instrument catalog. No trip or account writes
are made. Fullscreen is optional; the controls also fit short landscape viewports.

Each pointer owns its own instrument voice, so chords work across both rows and
releasing a single contact preserves the other notes. Sliding retargets that
contact only. Cancellation, lost capture, visibility changes, page departure,
instrument/octave changes and closing stop the relevant voices. A released contact
cannot start a delayed sample after decoding finishes. Keys support Space/Enter
for accessible computer-keyboard use.

The existing development instrument renderer plays long gated notes, released
through its stop/abort API. Samples and instrument definitions are shared; the
keyboard never changes the global selected instrument or announcement catalogs.
Instrument/octave preferences are best-effort local storage only. Quota failures
do not prevent playing. The audio engine is loaded when the keyboard first opens;
audio starts only from a note gesture. No microphone is used.

Validation: `node tests/home-keyboard.mjs` and
`node tests/home-keyboard-browser.cjs`. The focused GitHub workflow checks mobile
landscape and portrait bounds, native multi-touch chords, independent release,
sliding, cancellation, selection changes, fullscreen, delayed samples and
unavailable preference storage. Screenshots are retained as workflow artifacts.

Homepage-only releases use the `[home-only]` commit marker. The deployment guard
compares all changes to the live deployed commit, permits only homepage/keyboard
files, new keyboard language entries and generated language-pack-only changes in
other previews. It rejects timer, audio-engine, API and database source changes.
This profile runs the focused keyboard checks and a live keyboard browser check;
it skips the unrelated suites, audio rebuilds, migrations and service installers.
The normal release profile retains its existing checks.
