# Cajon Grooves

An app to create and play cajon grooves.

## Prototype

`prototype/groove-grid.html` is a single-file playable groove grid: a step sequencer with slap, tone, ghost and bass rows, synthesized with the Web Audio API (no samples). Open it in a browser and press play.

- Tap a cell once for a hit, twice for an accent, a third time to clear.
- Tempo, swing, metronome click, undo, and three bar lengths (4/4 sixteenths, 12/8, 12-count compás in eighths).
- Presets: Backbeat, Rumba flamenca, Bulería, Festejo (simplified starting points).
- A "Sound" switch picks between "Cajon" (synth fitted to a real cajon recording) and "Drum machine" (the original synth sounds).
- The groove is also shown as text (`X` accent, `x` hit, `.` rest), a candidate save/share format.
