"""3.3 progression UX: coach hint in the first battle, result card (reason, stats, trophies, achievements) fit on
320×568 and 390×844, lobby header league, profile achievements list, save round-trip incl. progress code."""
import json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html?quality=low&lobby=static'
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for w, h in [(320, 568), (390, 844)]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL, wait_until='load'); pg.wait_for_timeout(700)
        r = {'header0': pg.evaluate("() => document.querySelector('#tr').textContent")}
        pg.click('#play')
        for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
            try:
                pg.wait_for_timeout(500)
                if pg.is_visible(sel): pg.click(sel)
            except Exception: pass
        pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 175", timeout=40000)
        r['coachFirst'] = pg.evaluate("() => ({text: document.querySelector('#toast').textContent, on: document.querySelector('#toast').classList.contains('on'), coach: !!G.coach})")
        # Simulate a decisive match: the player destroys both enemy obelisks, holds the crystal, wins.
        pg.evaluate("""() => { for (const t of G.tw) if (t.team === 1 && !t.king) t.hp = 0;
          G.shrine.awards[0] = 1; G.stats.crystal = [48, 21]; G.stats.runes = [22, 25]; }""")
        pg.wait_for_timeout(300)
        pg.evaluate("() => { core(1).hp = 0; }")
        pg.wait_for_selector('#res', state='visible', timeout=10000); pg.wait_for_timeout(900)
        pg.screenshot(path=f'artifacts/qa/result-{w}.png')
        r['result'] = pg.evaluate("""() => { const res = document.querySelector('#res > div'), rr = res.getBoundingClientRect();
          const btns = [...document.querySelectorAll('#again,#rb')].map(e => { const q = e.getBoundingClientRect(); return [Math.round(q.top), Math.round(q.bottom), Math.round(q.height)]; });
          return {title: document.querySelector('#rt').textContent, rp: document.querySelector('#rp').textContent, sum: document.querySelector('#rsum').innerText.replace(/\\n+/g, ' | '),
            hint: document.querySelector('#rhint').textContent, cardTop: Math.round(rr.top), cardBottom: Math.round(rr.bottom), viewport: innerHeight, buttons: btns,
            scrollable: res.scrollHeight > res.clientHeight + 1, overflowX: document.documentElement.scrollWidth > innerWidth}; }""")
        r['save'] = pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('crystal-dominion-v1')); return {version: s.version, tr: s.tr, streak: s.streak, ach: Object.keys(s.ach), coin: s.coin, arenas: s.arenas}; }")
        r['code'] = pg.evaluate("() => { const c = exportCode(), d = importCode(c); return {ok: !!d, ach: d && Object.keys(d.ach).length, tr: d && d.tr}; }")
        pg.click('#rb'); pg.wait_for_timeout(500)
        r['header1'] = pg.evaluate("() => document.querySelector('#tr').textContent")
        pg.click('nav [data-t="profile"]'); pg.wait_for_timeout(300)
        r['profile'] = pg.evaluate("() => ({count: document.querySelector('#ach-count').textContent, done: document.querySelectorAll('#ach-list li.done').length, items: document.querySelectorAll('#ach-list li').length, record: document.querySelector('#record').textContent})")
        pg.locator('.achievements').scroll_into_view_if_needed(); pg.wait_for_timeout(200)
        pg.screenshot(path=f'artifacts/qa/profile-ach-{w}.png')
        # a reload keeps everything (sanitize keeps the 3.3 fields)
        pg.reload(wait_until='load'); pg.wait_for_timeout(600)
        r['afterReload'] = pg.evaluate("() => ({tr: S.tr, ach: Object.keys(S.ach).length, streak: S.streak, header: document.querySelector('#tr').textContent})")
        r['errors'] = errs
        out[w] = r
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
