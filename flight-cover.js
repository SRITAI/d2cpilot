/* Original 24-frame hero motion. Stop both timers when the scene leaves view. */
(() => {
const cover = document.querySelector('#hero');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const toggle = document.querySelector('#pause-cover');
let stopped = false, inView = true;
function paused() {return stopped || !inView || document.hidden || reduced.matches;}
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
  });
}

if (btnGroundedPlane) {
  btnGroundedPlane.addEventListener("click", () => {
    btnGroundedPlane.classList.remove("is-locked-shake");
    void btnGroundedPlane.offsetWidth;
    btnGroundedPlane.classList.add("is-locked-shake");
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
  Meta:['Zuck got paid.','Did you?','We run ads that make money for your business. Mark already has enough.','Mega sale','All-day comfort','Shop now'],
  Google:['Paid for clicks.','Got sales?','We match searches to products. “Free shoes” is a costly keyword.','Best shoes','Blue runners','Shop sizes'],
  Amazon:['Top of search.','Empty cart?','We fix listings and bids. A bestseller badge would look better than a bill.','Buy now','Lightweight mesh','Add to cart']
};
const tabs=Array.from(card.querySelectorAll('[data-air]'));
const chappalAnim={rafId:0,last:0,elapsed:0,frame:-1};
let mode='auto', channel='Meta', lastBeat=-1;
function setChappalFrame(f) {
  if(chappalAnim.frame===f) return;
  chappalAnim.frame=f;
  actor.style.setProperty('--chappal-bg-x', (f%6)*20+'%');
  actor.style.setProperty('--chappal-bg-y', Math.floor(f/6)*100/3+'%');
}
function offer(good) {
  card.classList.toggle('fixed-ad',good);
  card.querySelector('.fa-creative>b').textContent=spots[channel][good?4:3];
  card.querySelector('.fa-result').textContent=good?spots[channel][5]:'Rejected';
  hit.setAttribute('aria-label',good?'Replay the slap':'Slap this ad');
  hit.firstElementChild.textContent=good?'Replay the slap':'Slap this ad';
}
function impact(){
  card.classList.add('struck');
  card.classList.remove('thump');
  void stage.offsetWidth;
  card.classList.add('thump');
}
function startAgain(){
  Object.assign(chappalAnim,{elapsed:0,last:performance.now()});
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
  card.querySelector('.fa-channel b').textContent=channel;
  card.querySelector('.fa-channel small').textContent=channel==='Google'?'Search ad':'Sponsored';
  card.querySelector('.fa-fix').href='inquiry.html?service=Performance+Ads&platform='+channel;
  for(const t of tabs) t.setAttribute('aria-pressed',String(t.dataset.air===channel));
  const logo=tabs.find(t=>t.dataset.air===channel).querySelector('svg').cloneNode(true);
  for(const elem of logo.querySelectorAll('[id]')) elem.id+='-handset';
  for(const elem of logo.querySelectorAll('[fill^="url"]'))elem.setAttribute('fill','url(#flight-meta-lg-handset)');
  card.querySelector('.fa-channel i').replaceChildren(logo);
  announce.textContent='';
  mode='auto';startAgain();syncChappalMotion();
}
function tick(now) {
  chappalAnim.rafId=0;
  if(paused()||mode==='finished')return;
  const a=chappalAnim;
  a.elapsed+=Math.min(125,Math.max(0,now-a.last));a.last=now;
  if(mode==='auto'&&a.elapsed>=3510)startAgain();
  const f=Math.min(23,Math.floor(a.elapsed/120));
  setChappalFrame(f);
  const beat=f>=21?2:f>=14?1:0;
  if(beat>0&&beat!==lastBeat)impact();
  lastBeat=beat;
  if(mode==='manual'&&a.elapsed>=2730){
    mode='finished';
    card.classList.remove('thump','struck');
    offer(true);
    announce.textContent=channel+' ad updated. '+spots[channel][4]+'. '+spots[channel][5]+'.';
    return;
  }
  a.rafId=requestAnimationFrame(tick);
}
function syncChappalMotion(){
  cancelAnimationFrame(chappalAnim.rafId);
  if(paused()){
    if(mode!=='finished')card.classList.add('struck');
    setChappalFrame(14);return;
  }
  if(mode==='finished')return;
  chappalAnim.last=performance.now();
  chappalAnim.rafId=requestAnimationFrame(tick);
}
function slap(){
  if(paused()){
    mode=mode==='finished'?'auto':'finished';
    offer(mode==='finished');
    card.classList.toggle('struck',mode!=='finished');
    announce.textContent=mode==='finished'?'Updated ad. '+spots[channel][4]:'Original ad.';
    return;
  }
  if(mode==='manual')return;
  mode='manual';startAgain();
  chappalAnim.elapsed=12*120;
  setChappalFrame(12);
  syncChappalMotion();
}
for(const t of tabs)t.addEventListener('click',()=>switchChannel(t.dataset.air));
stage.addEventListener('click',slap);
const requested=new URLSearchParams(location.search).get('platform');
switchChannel(Object.hasOwn(spots,requested)?requested:'Meta');
function control() {
  const staticScene=paused();
  cover.classList.toggle('still',staticScene);
  toggle.hidden = reduced.matches;
  toggle.textContent = stopped ? '▷ Play' : 'Ⅱ Pause';
  toggle.setAttribute('aria-pressed',String(stopped));
  toggle.setAttribute('aria-label',stopped ? 'Play hero animations' : 'Pause hero animations');
  if (staticScene) {
    cancelAnimationFrame(spireAnim.rafId);
    cancelAnimationFrame(chappalAnim.rafId);
    if (reduced.matches) {setSpireFrame(0);setChappalFrame(14);card.classList.add('struck');}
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
