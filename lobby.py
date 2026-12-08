"""Lobby arena picker QA: screenshots at several viewports, overflow/text-fit checks, selection flow."""
import json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html?lobby=static'
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for w, h in [(320, 568), (390, 844), (430, 932), (820, 1180)]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=w < 600, has_touch=w < 600)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL, wait_until='load'); pg.wait_for_timeout(900)
        pg.locator('.arena-picker').scroll_into_view_if_needed()
        pg.wait_for_timeout(300)
        pg.screenshot(path=f'artifacts/qa/lobby-{w}.png')
        r = pg.evaluate("""() => {
          const cards=[...document.querySelectorAll('.arena-card')];
          const clipped=cards.filter(c=>{const n=c.querySelector('.arena-card-name');return n.scrollHeight>n.clientHeight+1}).map(c=>c.dataset.arena);
          const sizes=cards.map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]});
          const imgs=cards.map(c=>c.querySelector('img').naturalWidth);
          return {pageOverflow:document.documentElement.scrollWidth>innerWidth, clipped, sizes, imgs, selected:CDArenaPicker.selected(), royal:CDRoyal.selected(), small:document.querySelector('#play small').textContent};
        }""")
        # pick forest by tap/click and check persistence and sync
        pg.locator('.arena-card[data-arena="ember"]').scroll_into_view_if_needed()
        pg.click('.arena-card[data-arena="ember"]'); pg.wait_for_timeout(500)
        r['after'] = pg.evaluate("() => ({picker:CDArenaPicker.selected(), royal:CDRoyal.selected(), saved:localStorage.getItem('cd-world-36'), profile:document.querySelector('#royal-world-profile').value, checked:document.querySelector('.arena-card[aria-checked=true]').dataset.arena, small:document.querySelector('#play small').textContent, desc:document.querySelector('#arena-picker-desc').textContent})")
        pg.screenshot(path=f'artifacts/qa/lobby-{w}-picked.png')
        # profile select drives the cards back
        pg.evaluate("() => { const s=document.querySelector('#royal-world-profile'); s.value='forest'; s.dispatchEvent(new Event('change')); }"); pg.wait_for_timeout(200)
        r['profileSync'] = pg.evaluate("() => document.querySelector('.arena-card[aria-checked=true]').dataset.arena")
        # keyboard
        pg.focus('.arena-card[aria-checked=true]'); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(150)
        r['keyboard'] = pg.evaluate("() => [CDArenaPicker.selected(), document.activeElement.dataset.arena]")
        r['errors'] = errs
        out[w] = r
        pg.close()
    b.close()
print(json.dumps(out, ensure_ascii=False, indent=1))
