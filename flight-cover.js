/* Original 24-frame hero motion. Stop both timers when the scene leaves view. */
(() => {
const cover = document.querySelector('#hero');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const toggle = document.querySelector('#pause-cover');
let stopped = false, inView = true;
function paused() {return lens.open || stopped || !inView || document.hidden || reduced.matches;}
// 7. Hero Aviation Deck & 3D Spire Banner Wind Animation
// =========================================================
const btnGroundedPlane = document.querySelector("#btn-grounded-plane");
const hudPlaneTxt = document.querySelector("#hud-plane-status .hud-txt");
const spireBannerBtn = document.querySelector("#hero-slogan-pill");
const spireFlagSprite = document.querySelector("#spire-flag-sprite");

const spireAnim = {
  rafId: null,
  lastTime: 0,
  elapsedMs: 0,
  cycleMs: 1320,
  gustUntil: 0,
  frame: -1,
};

function setSpireFrame(idx) {
  if (!spireFlagSprite) return;
  const f = ((idx % 24) + 24) % 24;
  if (f === spireAnim.frame) return;
  spireAnim.frame = f;
  const col = f % 6;
  const row = Math.floor(f / 6);
  spireFlagSprite.style.setProperty("--spire-bg-x", `${(col * 20).toFixed(2)}%`);
  spireFlagSprite.style.setProperty("--spire-bg-y", `${(row * (100 / 3)).toFixed(4)}%`);
}

function tickSpireFlag(now) {
  if (!spireFlagSprite || paused()) {
    spireAnim.rafId = null;
    return;
  }
  const dt = Math.min(48, Math.max(0, now - (spireAnim.lastTime || now)));
  spireAnim.lastTime = now;
  const speed = now < spireAnim.gustUntil ? 1.9 : 1.0;
  spireAnim.elapsedMs = (spireAnim.elapsedMs + dt * speed) % spireAnim.cycleMs;
  const nextFrame = Math.floor((spireAnim.elapsedMs / spireAnim.cycleMs) * 24) % 24;
  setSpireFrame(nextFrame);
  spireAnim.rafId = requestAnimationFrame(tickSpireFlag);
}

function syncSpireMotion() {
  if (!spireFlagSprite) return;
  if (spireAnim.rafId) {
    cancelAnimationFrame(spireAnim.rafId);
    spireAnim.rafId = null;
  }
  if (paused()) {
    setSpireFrame(0);
    return;
  }
  spireAnim.lastTime = performance.now();
  setSpireFrame(0);
  spireAnim.rafId = requestAnimationFrame(tickSpireFlag);
}



if (spireBannerBtn) {
  spireBannerBtn.addEventListener("click", () => {
    spireAnim.gustUntil = performance.now() + 1100;
    window.D2CFlightAudio?.windGust();
  });
}

if (btnGroundedPlane) {
  btnGroundedPlane.addEventListener("click", () => {
    btnGroundedPlane.classList.remove("is-locked-shake");
    void btnGroundedPlane.offsetWidth;
    btnGroundedPlane.classList.add("is-locked-shake");
    window.D2CFlightAudio?.jetFlyby();
    if (hudPlaneTxt) {
      hudPlaneTxt.textContent = "CHOCKS LOCKED · WE FLY BRANDS";
      setTimeout(() => {
        hudPlaneTxt.textContent = "PLANES · LANDED ON HILL";
      }, 1500);
    }
  });
}

// =========================================================
// Slap this ad. The original 6 by 4 sheet drives both the idle loop and the manual strike.
const card=cover.querySelector('#hero-meta-stopper');
const actor=card.querySelector('#chappal-sprite');
const hit=card.querySelector('#btn-whack-reel');
const stage=card.querySelector('.fa-arena');
const announce=card.querySelector('#fa-status');
const spots={
  Meta:['Zuck got paid.','Did you?','We run ads that make money for your business. Mark already has enough.','Generic sale post','Outrun the alarm. Mesh runners for your morning 5K, ₹2,499','Shop now'],
  Google:['Paid for clicks.','Got sales?','We match searches to products. “Free shoes” is a costly keyword.','Generic shoes ad','Blue running shoes, ₹2,499. UK sizes 6 to 11','Shop by size'],
  Amazon:['Top of search.','Empty cart?','We fix listings and bids. A bestseller badge would look better than a bill.','Vague product title','Cobalt blue mesh running shoes, ₹2,499','Add to cart']
};
const tabs=Array.from(card.querySelectorAll('[data-air]'));
const chappalAnim={rafId:0,last:0,elapsed:0,frame:-1};
let arenaVisible = !('IntersectionObserver' in window);
let mode='auto', channel='Meta', lastBeat=-1;
function setChappalFrame(f) {
  if(chappalAnim.frame===f) return;
  chappalAnim.frame=f;
  actor.style.setProperty('--chappal-bg-x', (f%6)*20+'%');
  actor.style.setProperty('--chappal-bg-y', Math.floor(f/6)*100/3+'%');
}
const shoeArt = 'assets/ad-studio/';
const lens = document.createElement('dialog');
lens.id='ad-lens';
lens.setAttribute('aria-labelledby','lens-name');
lens.innerHTML='<div class="lens-top"><b id="lens-name"></b><button type="button" aria-label="Close ad preview">×</button></div><div class="lens-view"></div><div class="lens-tabs"><button type="button">Before</button><button type="button">After</button></div><small>Sample ad • Fictional product and prices</small>';
document.body.append(lens);
const zoom = stage.querySelector('.ad-zoom');
const glass = card.querySelector('.fa-screen');
const statusBar='<div class="ad-bar"><b>9:41</b><i></i><span>▴ ▰</span></div>';
const mag='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg>';
const logo='<span class="ad-icon">V</span>';
const photo=(id)=>'<img alt="" src="'+shoeArt+id+'.webp">';
const query='<div class="ad-query">'+mag+'blue running shoes</div>';
function screenFor(good) {
  let view;
  if(channel==='Meta') {
    view='<div class="ad-feed">'+logo+'<div><b>vanta.run</b><small>Sponsored</small></div><b>•••</b></div>'+
      (good?'<div class="ad-rush"><strong>OUTRUN<br>THE ALARM.</strong>'+photo('campaign')+'<span>VANTA / 01</span></div>':
      '<div class="ad-fail"><b>MEGA SALE!!!</b><em>BEST QUALITY</em>'+photo('detail')+'<b>HURRY UP!!!</b></div>')+
      '<div class="ad-shop">'+(good?'Shop now':'Learn more')+'<b>›</b></div>'+
      '<svg class="ad-icons" viewBox="0 0 164 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 18C-9 6 5-2 10 5C16-2 28 6 10 18Z"/><path d="M28 17l1-5A8 8 0 1 1 33 17Z M54 3h18L61 18l-1-9Z M60 9l12-6 M149 2h12v16l-6-5-6 5Z"/></svg>'+
      '<div class="ad-caption"><b>vanta.run</b> '+(good?'Mesh runners for your morning 5K. ₹2,499.':'New stock. DM for price.')+'</div>';
  } else if(channel==='Google'){
    view='<div class="ad-g"><span>G</span><span>o</span><span>o</span><span>g</span><span>l</span><span>e</span></div>'+query+
      '<div class="ad-nav"><b>All</b> Images &nbsp; Shopping &nbsp; Videos</div><div class="ad-serp"><b>Sponsored results</b>'+
      '<div class="ad-feed">'+logo+'<div><b>Vanta</b><small>vanta.example</small></div><b>⋮</b></div>'+
      '<div class="ad-title">'+(good?'Blue Running Shoes – ₹2,499':'Buy Shoes Online – Best Shoes')+'</div>'+
      '<div class="ad-body">'+(good?photo('detail')+'Breathable mesh. UK 6–11. Free delivery.':'Shop the best shoes. Great quality shoes at great prices.')+'</div>'+
      '<div class="ad-site">'+(good?'Shop by size':'Our site')+'<span>›</span></div><div class="ad-site">'+(good?'Returns & exchanges':'Read more')+'<span>›</span></div></div><div class="ad-hide">Hide sponsored results ⌃</div>';
  } else {
    view='<div class="ad-amz">'+query+'<small>⌖ &nbsp; Deliver to Gurugram</small></div>'+
      '<div class="ad-results">Results <small>Filters ⌄</small></div>'+
      '<div class="ad-pack">'+photo(good?'catalog':'detail')+'</div><div class="ad-list"><small>Sponsored ⓘ</small><b>VANTA</b>'+
      '<div>'+(good?'Men’s Mesh Running Shoes, Cobalt Blue':'SHOES FOR MEN NEW MODEL BEST')+'</div>'+
      '<strong>₹2,499</strong><div class="ad-ship">'+(good?'FREE delivery':'Delivery extra')+'</div><div class="ad-cart">Add to cart</div></div>';
  }
  return '<div class="ad-glass '+(good?'is-new':'is-old')+'">'+statusBar+view+'</div>';
}
function inspectAd(good){
  lens.querySelector('#lens-name').textContent=channel+' / '+({Meta:'Instagram feed',Google:'Search',Amazon:'Sponsored Products'})[channel];
  lens.querySelector('.lens-view').innerHTML=screenFor(good);
  lens.querySelectorAll('.lens-tabs button').forEach((b,i)=>b.setAttribute('aria-pressed',String(!!i===good)));
}
zoom.addEventListener('click',e=>{
  e.stopPropagation();
  inspectAd(card.classList.contains('fixed-ad'));
  lens.showModal();control();
});
lens.querySelector('.lens-top button').onclick=()=>lens.close();
lens.addEventListener('click',e=>{
  if(e.target===lens){const r=lens.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)lens.close();}
});
lens.addEventListener('close',()=>{control();zoom.focus({preventScroll:true})});
lens.querySelectorAll('.lens-tabs button').forEach((b,i)=>b.onclick=()=>inspectAd(!!i));
function offer(good) {
  card.classList.toggle('fixed-ad',good);
  glass.innerHTML=screenFor(good);
  const label=good?'Replay the slap':'Slap this ad';
  hit.setAttribute('aria-label',label);
  hit.firstElementChild.textContent=label;
  zoom.setAttribute('aria-label','Compare '+channel+' ads');
  stage.setAttribute('aria-label',channel+' sample ad. '+(good?spots[channel][4]:spots[channel][3]));
}

function impact(playSfx = false){
  card.classList.add('struck');
  card.classList.remove('thump');
  void stage.offsetWidth;
  card.classList.add('thump');
  if (playSfx) window.D2CFlightAudio?.slap();
}
function startAgain(){
  Object.assign(chappalAnim,{elapsed:0,last:performance.now(),lastLoopStep:-1});
  lastBeat=-1;
  card.classList.remove('thump','struck');
  offer(false);
}
function switchChannel(next){
  if(!(next in spots))return;
  channel=next;
  card.dataset.flightChannel=channel;
  const copy=spots[channel];
  card.querySelector('.fa-words h3 span').textContent=copy[0];
  card.querySelector('.fa-words h3 em').textContent=copy[1];
  card.querySelector('.fa-words p').textContent=copy[2];
  card.querySelector('.fa-fix').href='inquiry.html?service=Performance+Ads&platform='+channel;
  for(const t of tabs) t.setAttribute('aria-pressed',String(t.dataset.air===channel));
  announce.textContent='';
  mode='auto';startAgain();setChappalFrame(8);syncChappalMotion();
}
function holdAd(){
  return stopped || reduced.matches || lens.open || !arenaVisible;
}
if ('IntersectionObserver' in window) new IntersectionObserver(([entry])=>{
  const visible=entry.isIntersecting || entry.intersectionRatio>=.02;
  if(visible===arenaVisible)return;
  arenaVisible=visible;
  if(visible)syncChappalMotion();
  else cancelAnimationFrame(chappalAnim.rafId);
},{threshold:[0,.02]}).observe(stage);
const channelOrder=['Meta','Google','Amazon'];
function nextChannel(){
  return channelOrder[(channelOrder.indexOf(channel)+1)%channelOrder.length];
}
// Continuous active chappal animation: initial windup/strike (Bad -> Good), then seamless double-slap loop
const SLAP_INTRO = [8, 9, 10, 11, 12, 13, 14];
const SLAP_LOOP = [15, 16, 17, 18, 19, 20, 21, 22, 9, 10, 11, 12, 13, 14];
const FRAME_MS = 85;
const INTRO_END_MS = SLAP_INTRO.length * FRAME_MS;
const CHANNEL_CYCLE_MS = INTRO_END_MS + SLAP_LOOP.length * FRAME_MS * 2;
function tick(now) {
  chappalAnim.rafId=0;
  if(holdAd())return;
  const a=chappalAnim;
  a.elapsed+=Math.min(100,Math.max(0,now-a.last));a.last=now;
  const elapsed=a.elapsed;
  if(lastBeat!==1){
    const step=Math.min(SLAP_INTRO.length-1,Math.floor(elapsed/FRAME_MS));
    setChappalFrame(SLAP_INTRO[step]);
    if(step>=SLAP_INTRO.length-1){
      lastBeat=1;
      a.elapsed=INTRO_END_MS;
      a.lastLoopStep=-1;
      impact(mode==='manual');
      offer(true);
      mode='auto';
      announce.textContent=channel+' demo updated. '+spots[channel][4]+'. '+spots[channel][5]+'.';
    }
  } else {
    const loopElapsed=Math.max(0,elapsed-INTRO_END_MS);
    const loopTick=Math.floor(loopElapsed/FRAME_MS);
    const step=loopTick%SLAP_LOOP.length;
    setChappalFrame(SLAP_LOOP[step]);
    if(step!==a.lastLoopStep){
      a.lastLoopStep=step;
      if(step===4 || step===SLAP_LOOP.length-1){
        impact(false);
      }
    }
    if(elapsed>=CHANNEL_CYCLE_MS){
      switchChannel(nextChannel());
      return;
    }
  }
  a.rafId=requestAnimationFrame(tick);
}
function syncChappalMotion(){
  cancelAnimationFrame(chappalAnim.rafId);
  if(holdAd()){
    card.classList.remove('struck','thump');
    setChappalFrame(14);return;
  }
  chappalAnim.last=performance.now();
  chappalAnim.rafId=requestAnimationFrame(tick);
}
function slap(){
  arenaVisible=true;
  if(stopped||reduced.matches){
    const fixed=!card.classList.contains('fixed-ad');
    mode='auto';
    if(fixed){lastBeat=1;chappalAnim.elapsed=INTRO_END_MS;setChappalFrame(14);offer(true);window.D2CFlightAudio?.slap();}
    else startAgain();
    card.classList.remove('thump','struck');
    announce.textContent=fixed?'Updated ad. '+spots[channel][4]:'Original ad.';
    return;
  }
  const replay=card.classList.contains('fixed-ad');
  mode='manual';startAgain();
  const startStep=replay?0:3;
  chappalAnim.elapsed=startStep*FRAME_MS;
  setChappalFrame(SLAP_INTRO[startStep]);
  syncChappalMotion();
}
for(const t of tabs)t.addEventListener('click',()=>{window.D2CFlightAudio?.toggleSwitch();switchChannel(t.dataset.air);});
stage.addEventListener('click',slap);
const requested=new URLSearchParams(location.search).get('platform');
switchChannel(Object.hasOwn(spots,requested)?requested:'Meta');
function control() {
  const staticScene=stopped||reduced.matches||lens.open||!inView;
  cover.classList.toggle('still',staticScene);
  toggle.hidden = reduced.matches;
  toggle.textContent = stopped ? '▷ Play' : 'Ⅱ Pause';
  toggle.setAttribute('aria-pressed',String(stopped));
  toggle.setAttribute('aria-label',stopped ? 'Play hero animations' : 'Pause hero animations');
  if (staticScene) {
    cancelAnimationFrame(spireAnim.rafId);
    cancelAnimationFrame(chappalAnim.rafId);
    if (reduced.matches) {setSpireFrame(0);setChappalFrame(14);card.classList.remove('struck','thump');}
    return;
  }
  syncSpireMotion();
  syncChappalMotion();
}
toggle.addEventListener('click',()=>{stopped=!stopped;control();});
reduced.addEventListener('change',control);
document.addEventListener('visibilitychange',control);
if ('IntersectionObserver' in window) new IntersectionObserver(([entry])=>{
  if (inView !== entry.isIntersecting) {inView = entry.isIntersecting; control();}
}).observe(cover);
control();
})();
