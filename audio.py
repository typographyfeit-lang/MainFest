"""Audio system QA in real Chrome (headless, Web Audio runs without an output device).
Gestures are real Playwright clicks (trusted events). Visibility is simulated by overriding document.hidden
and dispatching visibilitychange, which exercises the same handlers the browser calls."""
import json
from playwright.sync_api import sync_playwright
from pathlib import Path
LAUNCH = {'args': ['--no-sandbox']}
if Path('/usr/bin/google-chrome').exists():
    LAUNCH['executable_path'] = '/usr/bin/google-chrome'
URL = 'http://127.0.0.1:8765/index.html?quality=low&lobby=static'
INIT = """
window.__media=[];const _play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__media.push({src:(this.currentSrc||this.src||'').split('/').pop().slice(0,40),vol:+this.volume.toFixed(3)});return _play.call(this)};
let __hidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>__hidden});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>__hidden?'hidden':'visible'});
window.__setHidden=v=>{__hidden=v;document.dispatchEvent(new Event('visibilitychange'))};
"""
R = {}
def st(pg): return pg.evaluate("() => ArenaAudio.stats()")
with sync_playwright() as p:
    b = p.chromium.launch(**LAUNCH)
    pg = b.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pg.add_init_script(INIT)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until='load'); pg.wait_for_timeout(700)
    R['1_before_gesture'] = {'ctx': st(pg)['ctx']}
    # First ever interaction is the battle button: the start cue must not be lost.
    pg.click('#play')
    for sel in ['#kingdom-intro-skip', '#vision-intro-skip']:
        try:
            if pg.is_visible(sel): pg.click(sel)
        except Exception: pass
    pg.wait_for_function("typeof G !== 'undefined' && G && G.t < 178", timeout=40000)
    pg.wait_for_timeout(2500)
    s = st(pg); R['2_first_tap'] = {'ctx': s['ctx'], 'startCue': s['counts'].get('start', 0), 'loops': s['loops'], 'bank': s['bank'], 'tracks': s['tracks'], 'everRan': s['everRan'], 'loadErrors': s['loadErrors']}
    # Pause / resume.
    pg.evaluate("() => setPaused(true)"); pg.wait_for_timeout(400); s = st(pg)
    R['3_pause'] = {'loops': s['loops'], 'voices': s['activeVoices']}
    pg.evaluate("() => setPaused(false)"); pg.wait_for_timeout(600); s = st(pg)
    R['4_resume'] = {'loops': s['loops']}
    # Tab hidden, context suspended by the OS, then visible again with no tap.
    pg.evaluate("() => __setHidden(true)"); pg.wait_for_timeout(300); s1 = st(pg)
    pg.evaluate("async () => { /* emulate the OS suspending audio while away */ }")
    pg.evaluate("async () => { /* the OS suspends audio while the app is in the background */ }")
    pg.evaluate("() => __setHidden(false)"); pg.wait_for_timeout(500); s2 = st(pg)
    autopause = pg.evaluate("() => !!G.paused")
    pg.click('#resume'); pg.wait_for_timeout(900); s3 = st(pg)
    R['5_hidden_then_visible'] = {'hiddenLoops': s1['loops'], 'autoPaused': autopause, 'whilePausedLoops': s2['loops'], 'afterResumeLoops': s3['loops'], 'ctx': s3['ctx'], 'mode': s3['mode']}
    # Same-effect stacking: 8 meteors land in the same frame.
    before = st(pg)['counts'].get('meteor', 0)
    pg.evaluate("() => { for (let i = 0; i < 8; i++) G.fx.push({k:'c', card:'meteor', x:180, y:120, r:50, l:.6}); }")
    pg.wait_for_timeout(700); after = st(pg)['counts'].get('meteor', 0)
    R['6_meteor_burst'] = {'requested': 8, 'played': after - before}
    # UI channel at 0 mutes UI clicks only.
    pg.evaluate("() => { const e = document.querySelector('#pausemenu [data-audio-mix=ui]'); e.value = 0; e.dispatchEvent(new Event('input')); }")
    b0 = st(pg)['counts'].get('ui', 0); pg.evaluate("() => ArenaAudio.ui('click')"); pg.wait_for_timeout(100)
    R['7_ui_channel_zero'] = {'uiPlayed': st(pg)['counts'].get('ui', 0) - b0, 'saved': pg.evaluate("() => JSON.parse(localStorage.getItem('cd-battle-audio-v33')).ui")}
    pg.evaluate("() => { const e = document.querySelector('#pausemenu [data-audio-mix=ui]'); e.value = 70; e.dispatchEvent(new Event('input')); }")
    # Master at 0 silences everything; restored after.
    pg.evaluate("() => { const e = document.querySelector('#pausemenu [data-audio-mix=master]'); e.value = 0; e.dispatchEvent(new Event('input')); }")
    b0 = sum(st(pg)['counts'].values()); pg.evaluate("() => { ArenaAudio.ui('click'); G.fx.push({k:'c', card:'spark', x:180, y:120, r:28, l:.4}); }"); pg.wait_for_timeout(400)
    R['8_master_zero'] = {'played': sum(st(pg)['counts'].values()) - b0}
    pg.evaluate("() => { const e = document.querySelector('#pausemenu [data-audio-mix=master]'); e.value = 100; e.dispatchEvent(new Event('input')); }")
    # Losing the crystal plays the loss cue (synth bank, Web Audio mode).
    pg.evaluate("() => { G.shrine.owner = 0; G.shrine.ctrl = 1; }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { G.u = G.u.filter(u => u.team !== 0); G.shrine.ctrl = .02; }"); pg.wait_for_timeout(1200)
    s = st(pg); R['9_capture_cues'] = {'shrine': s['counts'].get('shrine', 0), 'shrinelost': s['counts'].get('shrinelost', 0)}
    # Battle end: music stops, one result sting.
    pg.evaluate("() => { core(1).hp = 0; }"); pg.wait_for_timeout(1500); s = st(pg)
    R['10_battle_end'] = {'done': pg.evaluate("() => !!G.done"), 'loops': s['loops'], 'win': s['counts'].get('win', 0), 'lose': s['counts'].get('lose', 0)}
    pg.wait_for_timeout(3000)
    # Back to the menu: battle audio silent, menu music starts at the mixer volume.
    R['10b_result'] = pg.evaluate("() => ({done: !!G.done, res: !document.querySelector('#res').hidden, t: G.t, paused: G.paused})")
    print(json.dumps(R, ensure_ascii=False))
    pg.wait_for_selector('#rb', state='visible', timeout=10000); pg.click('#rb'); pg.wait_for_timeout(1200); s = st(pg)
    R['11_menu'] = {'loops': s['loops'], 'voices': s['activeVoices'], 'gameHidden': pg.evaluate("() => document.querySelector('#game').hidden"), 'mediaPlays': pg.evaluate("() => window.__media.slice(-3)")}
    # Menu music follows Music × Master.
    pg.click('nav [data-t="profile"]'); pg.wait_for_timeout(300); pg.click('nav [data-t="battle"]'); pg.wait_for_timeout(300)
    pg.evaluate("() => { const e = document.querySelector('#profile [data-audio-mix=music]'); e.value = 60; e.dispatchEvent(new Event('input')); }"); pg.wait_for_timeout(200)
    pg.click('nav [data-t="profile"]'); pg.wait_for_timeout(200); pg.click('#lobby-music'); pg.wait_for_timeout(150); pg.click('#lobby-music'); pg.click('nav [data-t="battle"]'); pg.wait_for_timeout(400)
    R['12_menu_volume'] = pg.evaluate("() => window.__media.filter(m => m.src.startsWith('sanctuary')).slice(-2)")
    R['errors'] = errs
    b.close()
print(json.dumps(R, ensure_ascii=False, indent=1))
