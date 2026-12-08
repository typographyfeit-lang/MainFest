# Crystal Dominion 3.3 — tests

Headless, no GPU needed:

- `node tests/capture-scenarios.js` — crystal capture scenarios (8 design scenarios + 8 exploit checks).
- `node check-matches-39.js` — 51 deterministic bot-vs-script matches (stability, awards, outcomes; not a human playtest).
- `python3 check-logic.py` — DOM + gameplay regression on 5 phone widths with a mocked renderer.

Browser (Playwright + Chrome, start `python3 -m http.server 8765` in the repo first; output in `artifacts/qa/`):

- `tests/browser/smoke.py` — battle starts, capture meter reads, audio bank loads, console clean.
- `tests/browser/worlds.py` — real battle capture of all five arena worlds.
- `tests/browser/previews.py .` — regenerates `arena-card-<world>-60.webp` from the real renderer.
- `tests/browser/lobby.py` — arena picker on 320/390/430/820 px: fit, selection, save, profile sync, keyboard.
- `tests/browser/hudfit.py` — capture meter text fit for every state on 320/390 px.
- `node tests/balance-audit.js` — balance audit: duels, siege, strategies, card contribution (~90 s).
- `tests/browser/perf.py` — three battles in a row: draw calls, memory, leaks, audio after quit.
- `tests/browser/result.py` — 3.3 result card, coach, leagues, achievements, save round-trip.
- `tests/browser/audio.py` — first-tap unlock, pause, background/return, stacking limit, UI/master channels,
  capture cues, battle end, menu music volume.
