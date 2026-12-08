"""Technical audit in Chrome: three battles in a row (start → 25 s → quit), renderer stats and JS heap per cycle,
frame time under software WebGL, console errors. Leaks show up as growing geometries/textures/heap across cycles."""
import json, sys
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html?quality=' + (sys.argv[1] if len(sys.argv) > 1 else 'medium') + '&lobby=static'
res = {'cycles': []}
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGE ' + str(e)))
    pg.on('console', lambda m: errs.append(m.type + ' ' + m.text[:160]) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load'); pg.wait_for_timeout(1500)
    for cycle in range(3):
        pg.click('#play')
        for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
            try:
                pg.wait_for_timeout(600)
                if pg.is_visible(sel): pg.click(sel)
            except Exception: pass
        pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 178", timeout=60000)
        # the bot plays normally; the player sends a rune every 3 s so the field is busy
        pg.evaluate("() => { window.__pi = setInterval(() => { if (!G || G.done) return; const r = G.hand.filter(id => G.cool[0][id] <= 0 && !CARDS[id].sp); if (r.length) playRune(0, r[0], {x: [96,180,264][Math.floor(Math.random()*3)], y: 335}); }, 3000); }")
        pg.wait_for_timeout(20000)
        frames = pg.evaluate("""() => new Promise(r => { const t = []; let last = performance.now(), n = 0;
          function f(now) { t.push(now - last); last = now; if (++n < 90) requestAnimationFrame(f); else r(t); } requestAnimationFrame(f); })""")
        frames.sort()
        st = pg.evaluate("() => { const s = V.stats(); return {quality: s.quality, dpr: s.dpr, shadow: s.shadowMode, rendererFps: s.fps, workMs: s.workMs, drawCalls: s.drawCalls, peakCalls: s.peakCalls, triangles: s.triangles, peakTriangles: s.peakTriangles, geometries: s.geometries, textures: s.textures, simUnits: G.u.length, fx: G.fx.length, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize/1048576).toFixed(1) : null}; }")
        st['frameMs'] = {'p50': round(frames[len(frames)//2], 1), 'p95': round(frames[int(len(frames)*.95)], 1)}
        pg.evaluate("() => clearInterval(window.__pi)")
        pg.evaluate("() => setPaused(true)"); pg.wait_for_timeout(300)
        pg.evaluate("() => leaveBattle()")
        pg.wait_for_timeout(1500)
        try: pg.evaluate("() => window.gc && window.gc()")
        except Exception: pass
        pg.wait_for_timeout(500)
        st['afterQuit'] = pg.evaluate("() => { const s = V.stats(); return {heapMB: performance.memory ? +(performance.memory.usedJSHeapSize/1048576).toFixed(1) : null, geometries: s.geometries, textures: s.textures, gameHidden: document.querySelector('#game').hidden, audioLoops: ArenaAudio.stats().loops, voices: ArenaAudio.stats().activeVoices}; }")
        res['cycles'].append(st)
    res['errors'] = errs
    b.close()
print(json.dumps(res, ensure_ascii=False, indent=1, default=str))
