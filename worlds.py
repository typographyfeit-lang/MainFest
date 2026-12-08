"""Capture every arena world in a real battle (Chrome, software WebGL). Output: <out>/world-<k>.png + JSON."""
import sys, json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html'
out = sys.argv[1] if len(sys.argv) > 1 else 'artifacts/qa'
worlds = sys.argv[2].split(',') if len(sys.argv) > 2 else ['royal', 'forest', 'frost', 'ember', 'sky']
res = {}
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for k in worlds:
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append('PAGE ' + str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(f'{URL}?world={k}&quality=medium&lobby=static', wait_until='load')
        pg.wait_for_timeout(800)
        pg.click('#play')
        pg.wait_for_timeout(1200)
        for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
            try:
                if pg.is_visible(sel):
                    pg.click(sel)
            except Exception:
                pass
        pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 178", timeout=60000)
        pg.evaluate("() => { G.at = 1e9; setPaused(true); }")
        pg.wait_for_timeout(400)
        pg.evaluate("() => { document.querySelector('#pausemenu').hidden = true; }")
        pg.wait_for_timeout(600)
        pg.locator('#cv').screenshot(path=f'{out}/world-{k}.png')
        info = pg.evaluate("() => ({selected: window.CDRoyal && CDRoyal.selected(), stats: window.CDRoyal && CDRoyal.stats(), towers: G.tw.map(t => [t.x, t.y]), shrine: [SHRINE.x, SHRINE.y, SHRINE.rad]})")
        res[k] = {'info': info, 'errors': errs[:5]}
        pg.close()
    b.close()
print(json.dumps(res, ensure_ascii=False, default=str))
