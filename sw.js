// Living Battlefield 3.3: additive arena and audio update, existing gameplay and lobby unchanged.
// Sanctum 5.1: precache list regenerated from index.html (every ?v= matches the page), new layers and assets added.
// Crystal Dominion 3.2 (build 60): capture meter, world identity layer, arena picker cards and previews, audio fixes.
// Crystal Dominion 3.3 (build 61): leagues, achievements, match summary, first-battle coach, balance pass.
// Crystal Dominion 4.0 (build 62): shard economy, daily rewards, quests, trials, mastery, store (demo mode), profile, unified battle cards.
// Crystal Dominion 4.1 (build 63): cubes + premium shards, 10 rune levels, Path of 50 days, events, ads bridge, chest, offers, reference menu.
// Crystal Dominion 5.0 (build 70): campaign «Поход» (campaign-70.js, campaign-ui-70.js, campaign-70.css, boss-*-70.webp), adaptive bot, larger units.
// Crystal Dominion 4.7 (build 69): Android performance — LOW/MEDIUM/HIGH profiles with auto-detection (quality-69.js),
// static decor merge, context-loss recovery, audio sleep in background, idle model preload, no SW inside the app shell.
// Crystal Dominion 4.6 (build 68): free game — real-money store, demo purchases and the rewarded-ads bridge removed;
// shards are earned in play (meta-62.js, meta-ui-62.js, meta-62.css, ui-64.css, icons-64.js).
// Crystal Dominion 4.5 (build 67): hero models 6.7 (heroes-67.js, *-hero-67.glb, guardian-*-67.glb, hero-atlas-67.webp),
// compact GLB decoding (binary-models.js), LOD + translation tracks (character-models-37.js), wind-up/victory (characters.js).
// Crystal Dominion 4.4 (build 66): realms — six distinct arenas (realms-66.js), arena picker with preview (arena-picker-66.js/css).
// Crystal Dominion 4.3 (build 65): friend 1v1 mode (pvp-65.js, pvp-65.css). pvp-config-65.js is deliberately not cached so a new server address applies without a new build; server files are not cached.
// Crystal Dominion 4.2 (build 64): premium UI overhaul, design system ui-64.css, SVG icon set icons-64.js, 6-tab navigation, settings screen.
// Svetorun 6.1.1 (build 75): loading screen before a battle, graphics programs prepared ahead, shadows no longer switch mid-battle.
const VERSION='crystal-dominion-76-app';
const CORE=[
 
 
 
 
 
 
 
 
 
 
 
 
 'arena-picker-66.css?v=67',
 'arena-picker-66.js?v=67',
 'realms-66.js?v=72',
 'pvp-65.js?v=75',
 'pvp-65.css?v=65',
 'icons-64.js?v=72',
 'ui-64.css?v=68',
 'battle-safe-silent-61.js?v=61',
 'citadel-38.js?v=72','camera-38.js?v=39','citadel-ui-38.js?v=39','citadel-38.css?v=46','imperial-scene-37.js?v=37',
 'battle-safe-sfx-37.js?v=37','battle-sfx-37.json','battle-sfx-37.wav','battle-ambience-37.mp3','royal-scene-37.js?v=66',
 'royal-ui-37.js?v=37','royal-37.css?v=37','runes-37.webp','royal-unit-atlas-37.webp','royal-floor-royal-37.webp',
 'royal-floor-forest-37.webp','royal-floor-frost-37.webp','royal-floor-ember-37.webp','royal-floor-sky-37.webp',
 'guard-imperial-37.glb?v=31','archer-imperial-37.glb?v=31','colossus-imperial-37.glb?v=31','imp-imperial-37.glb?v=31',
 'mage-imperial-37.glb?v=31','hounds-imperial-37.glb?v=31','swarm-imperial-37.glb?v=31','brute-imperial-37.glb?v=31',
 'citadel-imperial-37.glb?v=31','./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','cards-v27.svg',
 'kingdom-scene-35.js?v=70','kingdom-ui-35.js?v=72','kingdom-35.css?v=35','runes-35.webp','guardians-35.webp','guardian-titan-35.glb?v=31',
 'guardian-dragon-35.glb?v=31','guardian-phoenix-35.glb?v=31','guardian-frost-35.glb?v=31','visual-34.js?v=34','arena-floor-34.webp',
 'stone-reforged-34.webp','gold-reforged-34.webp','guard-reforged-34.glb?v=31','colossus-reforged-34.glb?v=31',
 'citadel-reforged-34.glb?v=31','style.css?v=31','three.min.js?v=31','three-fallback.js?v=31','quality-69.js?v=76','art.js?v=76','environment.js?v=69',
 'binary-models.js?v=67','hd-models.js?v=31','towers.js?v=69','character-models-37.js?v=72','characters.js?v=72',
 'audio-37.js?v=72','battle-safe-theme-331.mp3','battlefield-332.js?v=69','performance-332.js?v=69',
 'performance-332.css?v=69','battlefield-33.css?v=33','plate-76.js?v=76','render3d.js?v=76','campaign-70.js?v=72','game.js?v=76','campaign-ui-70.js?v=74','campaign-70.css?v=70','pwa.js?v=71','citadel-hd.glb?v=31',
 'guardian-hd.glb?v=31','guard-unit.glb?v=31','archer-unit.glb?v=31','colossus-unit.glb?v=31','imp-unit.glb?v=31','mage-unit.glb?v=31',
 'hounds-unit.glb?v=31','swarm-unit.glb?v=31','brute-unit.glb?v=31','lobby-32.css?v=32','lobby-32.js?v=74','sanctuary-bg.webp',
 'sanctuary-forge.webp','sanctuary-hall.webp','sanctuary-profile.webp','sanctuary-mask-74.webp','svetorun-display-74.woff','menu-74.css?v=75','light-76.css?v=76','menu-74.js?v=76','menu-scene-74.js?v=74',
 'sanctuary-ambient.mp3','battle-sfx-33.json','battle-sfx-33.wav','battle-theme-33.mp3','battle-tension-33.mp3','battle-ambience-33.mp3',
 'cards-43.css?v=45','winter-45.js?v=46','rift-46.js?v=56','premium-50.js?v=50','sanctum-51.js?v=51','impact-52.js?v=56','arena-53.js?v=53',
 'heroes-54.js?v=67','lumen-55.js?v=76','cards.webp?v=45','block-arena-lava-v2.glb?v=49','crystal-60.css?v=60','arena-picker-60.css?v=60',
 'arena-card-royal-60.webp','arena-card-forest-60.webp','arena-card-frost-60.webp',
 'arena-card-ember-60.webp','arena-card-sky-60.webp','progress-61.css?v=61',
 'meta-62.js?v=72','meta-ui-62.js?v=75','meta-62.css?v=68','update-72.css?v=73','clarity-72.js?v=72','abyss-72.js?v=72','update-72.js?v=76','cards-72.webp?v=72','heroes-67.js?v=72'];
// Large optional media: cached best-effort after the atomic core install. A missing file never blocks an update;
// the game falls back (hero models → previous models, arena previews → previous cards / placeholders).
const OPTIONAL=['priest-hero-72.glb?v=31','gryphon-hero-72.glb?v=31','wall-hero-72.glb?v=31','summoner-hero-72.glb?v=31','boss-titan-70.webp','boss-dragon-70.webp','boss-ice-70.webp','boss-phoenix-70.webp','boss-storm-70.webp','boss-abyss-70.webp','guard-hero-67.glb?v=31','archer-hero-67.glb?v=31','colossus-hero-67.glb?v=31','imp-hero-67.glb?v=31','mage-hero-67.glb?v=31','hounds-hero-67.glb?v=31','swarm-hero-67.glb?v=31','brute-hero-67.glb?v=31','guardian-titan-67.glb?v=31','guardian-dragon-67.glb?v=31','guardian-phoenix-67.glb?v=31','guardian-frost-67.glb?v=31','hero-atlas-67.webp?v=67','arena-preview-void-66.webp','arena-card-void-66.webp','arena-preview-sky-66.webp','arena-card-sky-66.webp','arena-preview-ember-66.webp','arena-card-ember-66.webp','arena-preview-frost-66.webp','arena-card-frost-66.webp','arena-preview-forest-66.webp','arena-card-forest-66.webp','arena-preview-royal-66.webp','arena-card-royal-66.webp'];
const scope=self.registration.scope;
const urls=new Set([...CORE,...OPTIONAL].map(path=>new URL(path,scope).href));
// Install atomically: do not remove a usable old cache until the complete new release is available.
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(VERSION);
 try{await cache.addAll(CORE.map(path=>new Request(new URL(path,scope),{cache:'reload'})));
  await Promise.allSettled(OPTIONAL.map(path=>cache.add(new Request(new URL(path,scope),{cache:'reload'}))));await self.skipWaiting();}
 catch(e){await caches.delete(VERSION);throw e;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('crystal-dominion-')&&k!==VERSION).map(k=>caches.delete(k)));await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||!req.url.startsWith(scope)||url.origin!==self.location.origin)return;
 // Navigation is network-first; don't cache a potentially mismatched future release.
 if(req.mode==='navigate'){
  event.respondWith((async()=>{try{const response=await fetch(req);if(response.ok)return response;throw Error('HTTP '+response.status)}catch(e){const cache=await caches.open(VERSION);return await cache.match(new URL('./',scope).href)||Response.error()}})());return;
 }
 if(!urls.has(req.url))return;
 event.respondWith((async()=>{
  const cache=await caches.open(VERSION);let hit=await cache.match(req.url);
  if(!hit){const r=await fetch(req.url);if(r.ok&&r.status===200){await cache.put(req.url,r.clone());}hit=r;}
  // Safari may request partial MP3 bytes even when cached; preserve offline music support.
  const range=req.headers.get('range');if(range&&url.pathname.endsWith('.mp3')&&hit.status===200){
   const b=await hit.arrayBuffer(),m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{'Content-Range':`bytes */${b.byteLength}`}});
   const from=m[1]?Number(m[1]):Math.max(0,b.byteLength-Number(m[2]));const to=m[1]&&m[2]?Math.min(b.byteLength-1,Number(m[2])):b.byteLength-1;
   if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||from>to||from>=b.byteLength)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${b.byteLength}`}});
   return new Response(b.slice(from,to+1),{status:206,headers:{'Content-Type':'audio/mpeg','Content-Length':String(to-from+1),'Content-Range':`bytes ${from}-${to}/${b.byteLength}`,'Accept-Ranges':'bytes'}});
  }return hit;
 })());
});
