import sys, json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html'
out = sys.argv[1] if len(sys.argv) > 1 else 'artifacts/qa'
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGE ' + str(e)))
    pg.on('console', lambda m: errs.append(m.type + ' ' + m.text) if m.type in ('error', 'warning') else None)
    pg.goto(URL + '?quality=low&lobby=static', wait_until='load')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f'{out}/lobby.png')
    pg.click('#play')
    pg.wait_for_timeout(1500)
    for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
        try:
            if pg.is_visible(sel):
                pg.click(sel)
        except Exception:
            pass
    pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 179", timeout=40000)
    pg.evaluate("() => { G.at = 999; for (const id of G.hand.filter(k => !CARDS[k].sp).slice(0, 2)) playRune(0, id, {x: 180, y: 335}); }")
    pg.wait_for_timeout(6000)
    st = pg.evaluate("() => ({t: G.t, shrine: {...G.shrine, awards: [...G.shrine.awards]}, bar: document.querySelector('#ev').textContent, el: document.querySelector('#el').style.width, audio: window.ArenaAudio && ArenaAudio.stats(), sw: !!navigator.serviceWorker})")
    pg.screenshot(path=f'{out}/battle.png')
    print(json.dumps({'state': st, 'errors': errs[:20]}, ensure_ascii=False, indent=1, default=str))
    b.close()
