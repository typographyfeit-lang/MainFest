"""Capture-meter text fit: force every meter state with the longest values on 320/390 px and measure overflow."""
import json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html?quality=low&lobby=static'
STATES = [
    ('capture', 1, -.99), ('capture', 0, .99), ('push', 1, -.62), ('push', 0, .62), ('contested', 0, .4), ('losing', 0, .3),
    ('owned', 1, -1), ('fading', 0, .45), ('shock', 0, .5), ('neutral', -1, 0)
]
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for w, h in [(320, 568), (390, 844)]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg.goto(URL, wait_until='load'); pg.wait_for_timeout(600); pg.click('#play')
        for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
            try:
                if pg.is_visible(sel): pg.click(sel)
            except Exception: pass
        pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 178", timeout=40000)
        rows = []
        for state, cand, ctrl in STATES:
            r = pg.evaluate("""([state,cand,ctrl]) => { setPaused(true); document.querySelector('#pausemenu').hidden = true;
              const s=G.shrine; Object.assign(s,{state,candidate:cand,ctrl,owner:state==='owned'?1:state==='losing'?0:-1,next:29.9,pulse:0,held:[2,2]}); G.hud.shrine=''; upd();
              const b=document.querySelector('#ev'),bar=document.querySelector('#bar');
              return {text:b.textContent, over:b.scrollWidth>bar.clientWidth+1, width:[b.scrollWidth,bar.clientWidth]}; }""", [state, cand, ctrl])
            rows.append(r)
            if state == 'push' and cand == 1:
                pg.screenshot(path=f'artifacts/qa/hud-{w}-push.png', clip={'x': 0, 'y': 0, 'width': w, 'height': 120})
        out[w] = rows
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
