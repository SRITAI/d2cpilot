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
// 8. DP-101 · Meta Ads — Chappal vs Scrolling Reel Controller
// =========================================================
const metaReelBtn = document.querySelector("#btn-whack-reel");
const metaReelScreen = document.querySelector("#meta-reel-screen");
const mrsPromoTag = document.querySelector("#mrs-promo-tag");
const mrsHookTitle = document.querySelector("#mrs-hook-title");
const mrsHookSub = document.querySelector("#mrs-hook-sub");
const mrsKpiPill = document.querySelector("#mrs-kpi-pill");
const mrsLikes = document.querySelector("#mrs-likes");
const mrsProgressFill = document.querySelector("#mrs-progress-fill");
const chappalSprite = document.querySelector("#chappal-sprite");
const leoMemeSprite = document.querySelector("#leo-meme-sprite");
const metaChappalStage = document.querySelector("#meta-chappal-stage");
const dp101Counter = document.querySelector("#dp101-counter");


const WEAK_META_REELS = [
  {
    tag: "WEAK HOOK #01",
    title: "50% OFF!! BUY NOW",
    sub: "Broad targeting · Zero product clarity",
    kpi: "SKIPPABLE",
    likes: "1.2k",
  },
  {
    tag: "WEAK HOOK #02",
    title: "HURRY! SALE ENDS",
    sub: "Generic stock clip",
    kpi: "UNCLEAR OFFER",
    likes: "840",
  },
  {
    tag: "WEAK HOOK #03",
    title: "STATIC SLIDE #14",
    sub: "No hook or reason to buy",
    kpi: "SAME OLD AD",
    likes: "412",
  },
];

const chappalAnim = {
  rafId: null,
  lastTime: 0,
  elapsedMs: 0,
  leoElapsedMs: 0,
  leoCycleMs: 1680,
  leoFrame: -1,
  cycleMs: 2880,
  frame: -1,
  reelIdx: 0,
  stoppedCount: 1,
  whacked1: false,
  whacked2: false,
  whackTimer: null,
};

function setReelScenario(idx) {
  if (!metaReelScreen) return;
  const rIdx = ((idx % WEAK_META_REELS.length) + WEAK_META_REELS.length) % WEAK_META_REELS.length;
  chappalAnim.reelIdx = rIdx;
  const item = WEAK_META_REELS[rIdx];
  metaReelScreen.dataset.reelIdx = String(rIdx);
  if (mrsPromoTag) mrsPromoTag.textContent = item.tag;
  if (mrsHookTitle) mrsHookTitle.textContent = item.title;
  if (mrsHookSub) mrsHookSub.textContent = item.sub;
  if (mrsKpiPill) mrsKpiPill.textContent = item.kpi;
  if (mrsLikes) mrsLikes.textContent = item.likes;
}

function updateStoppedCounter() {
  if (dp101Counter) {
    dp101Counter.textContent = `STOPPED · ${String(chappalAnim.stoppedCount).padStart(2, "0")}`;
  }
}

function triggerMetaWhack(increment) {
  if (!metaReelBtn) return;
  metaReelBtn.classList.remove("is-whacked");
  void metaReelBtn.offsetWidth;
  metaReelBtn.classList.add("is-whacked", "is-stopped");
  if (increment) {
    chappalAnim.stoppedCount = (chappalAnim.stoppedCount % 99) + 1;
    updateStoppedCounter();
  }
  clearTimeout(chappalAnim.whackTimer);
  chappalAnim.whackTimer = setTimeout(() => {
    metaReelBtn.classList.remove("is-whacked");
  }, 520);
}

function setChappalFrame(idx) {
  if (!chappalSprite) return;
  const f = ((idx % 24) + 24) % 24;
  if (f === chappalAnim.frame) return;
  chappalAnim.frame = f;
  const col = f % 6;
  const row = Math.floor(f / 6);
  chappalSprite.style.setProperty("--chappal-bg-x", `${(col * 20).toFixed(2)}%`);
  chappalSprite.style.setProperty("--chappal-bg-y", `${(row * (100 / 3)).toFixed(4)}%`);
}

function setLeoMemeFrame(idx) {
  if (!leoMemeSprite) return;
  const f = ((idx % 24) + 24) % 24;
  if (f === chappalAnim.leoFrame) return;
  chappalAnim.leoFrame = f;
  const col = f % 6;
  const row = Math.floor(f / 6);
  leoMemeSprite.style.setProperty("--leo-bg-x", `${(col * 20).toFixed(2)}%`);
  leoMemeSprite.style.setProperty("--leo-bg-y", `${(row * (100 / 3)).toFixed(4)}%`);
}

function tickChappalReel(now) {
  if (!chappalSprite || paused()) {
    chappalAnim.rafId = null;
    return;
  }
  const dt = Math.min(140, Math.max(0, now - (chappalAnim.lastTime || now)));
  chappalAnim.lastTime = now;

  // Drive Leo pointing meme loop independently inside the iPhone 17 Pro Max front display
  chappalAnim.leoElapsedMs = (chappalAnim.leoElapsedMs + dt) % chappalAnim.leoCycleMs;
  const leoIdx = Math.floor((chappalAnim.leoElapsedMs / chappalAnim.leoCycleMs) * 24) % 24;
  setLeoMemeFrame(leoIdx);

  const prevElapsed = chappalAnim.elapsedMs;
  const nextElapsed = (prevElapsed + dt) % chappalAnim.cycleMs;
  chappalAnim.elapsedMs = nextElapsed;

  // Wrapped around to fresh reel loop
  if (nextElapsed < prevElapsed) {
    chappalAnim.whacked1 = false;
    chappalAnim.whacked2 = false;
    if (metaReelBtn) metaReelBtn.classList.remove("is-stopped");
    setReelScenario(chappalAnim.reelIdx + 1);
  }

  const p = nextElapsed / chappalAnim.cycleMs;
  const fIdx = Math.floor(p * 24) % 24;
  setChappalFrame(fIdx);

  // Reel progress bar advances before first whack, freezes on contact
  if (mrsProgressFill) {
    const progPct = fIdx < 14 ? Math.min(96, (fIdx / 14) * 96) : 96;
    mrsProgressFill.style.width = `${progPct.toFixed(1)}%`;
  }

  // Exact impact trigger at Strike #1 (frame 14) and Strike #2 (frame 21)
  if (fIdx >= 14 && !chappalAnim.whacked1) {
    chappalAnim.whacked1 = true;
    triggerMetaWhack(true);
  }
  if (fIdx >= 21 && !chappalAnim.whacked2) {
    chappalAnim.whacked2 = true;
    triggerMetaWhack(false);
  }

  chappalAnim.rafId = requestAnimationFrame(tickChappalReel);
}

function syncChappalMotion() {
  if (!chappalSprite) return;
  if (chappalAnim.rafId) {
    cancelAnimationFrame(chappalAnim.rafId);
    chappalAnim.rafId = null;
  }
  setReelScenario(chappalAnim.reelIdx);
  updateStoppedCounter();
  if (paused()) {
    setChappalFrame(14);
    setLeoMemeFrame(18);
    if (metaReelBtn) {
      metaReelBtn.classList.add("is-stopped");
      metaReelBtn.classList.remove("is-whacked");
    }
    if (mrsProgressFill) mrsProgressFill.style.width = "92%";
    return;
  }
  chappalAnim.lastTime = performance.now();
  setChappalFrame(0);
  setLeoMemeFrame(0);
  chappalAnim.rafId = requestAnimationFrame(tickChappalReel);
}

function manualTriggerWhack() {
  if (paused()) {
    setReelScenario(chappalAnim.reelIdx + 1);
    chappalAnim.stoppedCount = (chappalAnim.stoppedCount % 99) + 1;
    updateStoppedCounter();
    return;
  }
  // Jump right to frame 12 windup so the chappal strikes again immediately!
  chappalAnim.elapsedMs = (12 / 24) * chappalAnim.cycleMs;
  chappalAnim.whacked1 = false;
  chappalAnim.whacked2 = false;
  if (metaReelBtn) metaReelBtn.classList.remove("is-stopped");
  setChappalFrame(12);
}


if (metaReelBtn) {
  metaReelBtn.addEventListener("click", manualTriggerWhack);
}
if (metaChappalStage) {
  metaChappalStage.closest('.meta-stage-arena').addEventListener("click", event => {
    if (!event.target.closest('button,a')) manualTriggerWhack();
  });
}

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
    if (reduced.matches) {setSpireFrame(0);setChappalFrame(14);setLeoMemeFrame(18);}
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
