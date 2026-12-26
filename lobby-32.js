'use strict';
// Living Sanctuary: entirely visual layer. Never writes battle state, deck, currency or progression.
(() => {
  const $=s=>document.querySelector(s), app=$('#app'), stage=$('#lobby-stage'), game=$('#game'), main=app.querySelector('main');
  if(!stage || !game) return;
  const modes=['auto','full','light','static'], modeKey='cd-lobby-quality-v32', musicKey='cd-lobby-music-v32';
  function stored(k, fallback){try{return localStorage.getItem(k) ?? fallback}catch(_){return fallback}}
  function write(k,v){try{localStorage.setItem(k,v)}catch(_){}}
  const motion=matchMedia('(prefers-reduced-motion: reduce)'), requested=new URLSearchParams(location.search).get('lobby');
  let preference=stored(modeKey,'auto');if(!modes.includes(preference))preference='auto';
  if(modes.includes(requested))preference=requested;
  let musicEnabled=stored(musicKey,'on')!=='off', interacted=false, inView=true, greetTimer=0;
  let menuVisible=false, active=false;
  const quality=$('#lobby-quality'), note=$('#lobby-quality-note'), musicButton=$('#lobby-music');quality.value=preference;
  const squad=$('#lobby-squad');
  const soundButton=app.querySelector('header [data-sound]');
  const music=new Audio('sanctuary-ambient.mp3');music.loop=true;music.preload='none';music.volume=.27;
  // 3.2: menu music follows the shared mixer (Master × Music); at the default 30 % music it keeps the old .27 level.
  let mix={music:30,master:100};try{const v=JSON.parse(stored('cd-battle-audio-v33','{}'));if(Number.isFinite(v.music))mix.music=v.music;if(Number.isFinite(v.master))mix.master=v.master}catch(_){}
  const menuVolume=()=>Math.max(0,Math.min(1,.9*mix.music/100*mix.master/100));
  document.addEventListener('cd-audio-mix',e=>{if(e.detail){mix={music:e.detail.music,master:e.detail.master};try{music.volume=menuVolume()}catch(_){}syncMusic()}});
  function masterOn(){return soundButton?.getAttribute('aria-pressed')!=='false' && stored('ba_audio_v27','on')!=='off'}
  function syncMusic(){
    musicButton.textContent=musicEnabled?'Включена':'Выключена';musicButton.setAttribute('aria-pressed',String(musicEnabled));
    if(interacted && menuVisible && musicEnabled && masterOn() && menuVolume()>0) {try{music.volume=menuVolume()}catch(_){}if(music.paused)music.play().catch(()=>{});} else if(!music.paused)music.pause();
  }
  // iOS grants media playback on touchend/click, not on a touch pointerdown: listen to all of them.
  for(const type of ['pointerdown','pointerup','touchend','click'])document.addEventListener(type,e=>{if(!e.isTrusted)return;if(type==='pointerdown'&&e.pointerType&&e.pointerType!=='mouse')return;interacted=true;syncMusic()},{passive:true});
  document.addEventListener('keydown',e=>{if(!e.isTrusted)return;interacted=true;syncMusic()});
  musicButton.addEventListener('click',()=>{musicEnabled=!musicEnabled;write(musicKey,musicEnabled?'on':'off');interacted=true;syncMusic()});
  if(soundButton)new MutationObserver(syncMusic).observe(soundButton,{attributes:true,attributeFilter:['aria-pressed']});
  const ids=['guard','archer','colossus','imp','mage','hounds','swarm','brute','meteor','spark'], ids72=['freeze','priest','gryphon','wall','rally','summoner'];
  const role={guard:'Крепкий защитник',archer:'Двое стрелков, бьют издалека',colossus:'Очень прочный, атакует только сооружения',imp:'Быстро бежит и взрывается',mage:'Огненный шар бьёт по площади',hounds:'Три быстрых зверя',swarm:'Четыре маленьких голема',brute:'Сильный и выносливый боец',meteor:'Удар по большой области',spark:'Молния по небольшой области',freeze:'Замораживает врагов и их башни',priest:'Лечит раненых рядом с собой',gryphon:'Летит над лавой прямо к башням',wall:'Три кристалла держат врагов 15 секунд',rally:'Лечит и ускоряет своих',summoner:'Зовёт маленьких големов'};
  function syncSquad(){const fragment=document.createDocumentFragment();for(const el of $('#deck').querySelectorAll('[data-id]')){const id=el.dataset.id,i=ids.indexOf(id),n=ids72.indexOf(id);if(i<0&&n<0)continue;const token=document.createElement('span');token.className='squad-token'+(n<0?'':' t72');token.style.backgroundPosition=n<0?`${(i%5)*25}% ${i<5?0:100}%`:`${(n%3)*50}% ${n<3?0:100}%`;const name=el.querySelector('.rune-name')?.textContent||id;token.title=name;token.setAttribute('role','img');token.setAttribute('aria-label',name);fragment.append(token)}squad.replaceChildren(fragment)}
  new MutationObserver(syncSquad).observe($('#deck'),{childList:true,subtree:true});syncSquad();
  $('#lobby-edit').addEventListener('click',()=>app.querySelector('nav [data-t="cards"]').click());
  $('#cards').addEventListener('click',e=>{const el=e.target.closest('[data-id]');if(!el||!role[el.dataset.id])return;const name=el.querySelector('.rune-name')?.textContent||el.dataset.id;$('#lobby-rune-info').textContent=`${name} — ${role[el.dataset.id]}.`});
  const help=$('#lobby-help'),rules=$('#lobby-rules');help.addEventListener('click',()=>{rules.hidden=!rules.hidden;help.setAttribute('aria-expanded',String(!rules.hidden));if(!rules.hidden)rules.scrollIntoView({block:'nearest',behavior:motion.matches?'auto':'smooth'})});
  // 6.1: a tap on the scene wakes the hero under the finger; the line below says who it is.
  const CALM='Святилище ждёт тебя', whisper=$('#lobby-whisper');
  function pulse(e){const id=window.CDMenuScene&&CDMenuScene.touch&&e&&e.clientX?CDMenuScene.touch(e.clientX,e.clientY):'';let text='Кристалл отвечает тебе';if(id){let name=id,lv='';try{name=CARDS[id].n;lv=` · уровень ${levelOf(id)}`}catch(_){}text=`${name}${lv}. ${role[id]||''}`}else if(window.CDMenuScene)CDMenuScene.flash&&CDMenuScene.flash(.9);
    whisper.textContent=text;stage.classList.remove('blessed');void stage.offsetWidth;stage.classList.add('blessed');clearTimeout(greetTimer);greetTimer=setTimeout(()=>{stage.classList.remove('blessed');whisper.textContent=CALM},3200);}
  $('#lobby-bless').addEventListener('click',pulse);
  function effective(){if(motion.matches||preference==='static')return 'static';if(preference==='light')return 'light';if(preference==='full')return 'full';const weak=window.CDQuality&&CDQuality.tier?CDQuality.tier()==='low':(navigator.hardwareConcurrency<=2||(navigator.deviceMemory&&navigator.deviceMemory<=2));return weak?'light':'auto'}
  function refresh(){
    menuVisible=!document.hidden&&game.hidden&&$('#res').hidden;
    active=menuVisible&&$('#battle').classList.contains('on')&&inView;
    const mode=effective();app.dataset.home=$('#battle').classList.contains('on')?'1':'0';app.dataset.menuVisible=menuVisible?'1':'0';app.dataset.lobbyActive=active?'1':'0';app.dataset.lobbyMode=mode;
    note.textContent=motion.matches?'Включено системное уменьшение движения.':mode==='full'?'Вода, свет и твой отряд двигаются всегда. Расходует больше заряда.':mode==='static'?'Движение отключено.':mode==='light'?'Красивый неподвижный кадр. Бережёт заряд и слабые телефоны.':'Вода, свет и твой отряд двигаются. Игра сама упростит сцену, если телефону тяжело.';
    syncMusic();
  }
  quality.addEventListener('change',()=>{preference=quality.value;write(modeKey,preference);refresh()});
  const observer=new MutationObserver(refresh);observer.observe(game,{attributes:true,attributeFilter:['hidden']});observer.observe($('#res'),{attributes:true,attributeFilter:['hidden']});observer.observe($('#battle'),{attributes:true,attributeFilter:['class']});
  app.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>{main.scrollTop=0;refresh()}));
  document.addEventListener('visibilitychange',refresh);window.addEventListener('pagehide',()=>{music.pause()});window.addEventListener('pageshow',refresh);
  if(motion.addEventListener)motion.addEventListener('change',refresh);else motion.addListener(refresh);
  if('IntersectionObserver' in window)new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;refresh()},{threshold:.02}).observe(stage);
  refresh();
})();
