"""Render the menu preview of every arena world from the real game renderer (no units), then crop to card size.
Writes <repo>/arena-card-<world>-60.webp (2x card resolution)."""
import io, sys
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
from PIL import Image
URL = 'http://127.0.0.1:8765/index.html'
repo = sys.argv[1]
worlds = ['royal', 'forest', 'frost', 'ember', 'sky']
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    for k in worlds:
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg.goto(f'{URL}?world={k}&quality=high&lobby=static', wait_until='load')
        pg.wait_for_timeout(800)
        pg.click('#play')
        pg.wait_for_function("typeof G !== 'undefined' && G && !document.querySelector('#game').hidden", timeout=60000)
        pg.evaluate("() => { G.at = 1e9; }")
        for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
            try:
                if pg.is_visible(sel):
                    pg.click(sel)
            except Exception:
                pass
        pg.wait_for_function("G.t < 178.5", timeout=60000)
        pg.evaluate("() => { G.u = []; G.fx = []; for (const s of ['#kingdom-phase','#banner','#toast']) { const e=document.querySelector(s); if (e) e.style.visibility='hidden'; } }")
        pg.wait_for_timeout(1500)
        png = pg.locator('#cv').screenshot()
        im = Image.open(io.BytesIO(png)).convert('RGB')
        w, h = im.size
        # card crop: the enemy fortress, both obelisks, the crystal and the rift (top 56% of the field)
        crop = im.crop((0, int(h * .02), w, int(h * .02) + int(w * .74)))
        crop.resize((360, 266), Image.LANCZOS).save(f'{repo}/arena-card-{k}-60.webp', 'WEBP', quality=82, method=6)
        im.save(f'artifacts/qa/full-{k}.png')
        pg.close()
    b.close()
print('ok')
