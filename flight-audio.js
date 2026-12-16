/* D2CPilot Synthesized Aviation & Ground Crew Sound Engine (Web Audio API) */
(() => {
  'use strict';

  const STORAGE_KEY = 'd2c-sfx-muted';
  let muted = false;
  try {
    muted = sessionStorage.getItem(STORAGE_KEY) === '1';
  } catch {}

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let toggleBtn = null;

  // Active long-running sound handles so resets or pagehide stop cleanly
  const activeFuel = { nodes: [], timers: [], running: false };
  const activeEngine = { nodes: [], timers: [], running: false };

  function ensureContext(fromUserGesture = false) {
    if (muted) return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!ctx) {
      if (!fromUserGesture) return null;
      ctx = new AudioCtor();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.72;
      master.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      if (!fromUserGesture) return null;
      ctx.resume().catch(() => {});
    }
    return ctx.state === 'running' || fromUserGesture ? ctx : null;
  }

  function unlockFromGesture() {
    if (!muted) ensureContext(true);
  }

  ['pointerdown', 'click', 'keydown'].forEach(ev => {
    window.addEventListener(ev, unlockFromGesture, { capture: true, passive: true });
  });

  function getNoiseBuffer(ac) {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const len = ac.sampleRate * 3;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    // Warm pink/brown-weighted white noise mix for liquid, wind, and turbine textures
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      ch[i] = Math.max(-1, Math.min(1, b0 + b1 + b2 + white * 0.18));
    }
    noiseBuf = buf;
    return buf;
  }

  function clearHandle(handle) {
    handle.running = false;
    handle.timers.splice(0).forEach(clearTimeout);
    handle.nodes.splice(0).forEach(n => {
      try { if (typeof n.stop === 'function') n.stop(); } catch {}
      try { n.disconnect(); } catch {}
    });
  }

  function stopAll() {
    clearHandle(activeFuel);
    clearHandle(activeEngine);
  }

  window.addEventListener('pagehide', stopAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAll();
  });

  function updateToggleUi() {
    if (!toggleBtn) return;
    toggleBtn.setAttribute('aria-pressed', String(!muted));
    toggleBtn.setAttribute('aria-label', muted ? 'Turn sound effects on' : 'Mute sound effects');
    toggleBtn.classList.toggle('is-muted', muted);
    const lbl = toggleBtn.querySelector('.d2c-sfx-lbl');
    if (lbl) lbl.textContent = muted ? 'SFX OFF' : 'SFX ON';
  }

  function setMuted(next) {
    muted = Boolean(next);
    try { sessionStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch {}
    if (muted) {
      stopAll();
      if (master && ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    } else {
      const ac = ensureContext(true);
      if (master && ac) master.gain.setTargetAtTime(0.72, ac.currentTime, 0.03);
      playToggleSwitch();
    }
    updateToggleUi();
  }

  // Inject compact aviation SFX mute pill in bottom-right corner
  function mountToggle() {
    if (toggleBtn || !document.body) return;
    const style = document.createElement('style');
    style.textContent =
      '#d2c-sound-toggle{position:fixed;right:14px;bottom:14px;z-index:92;display:inline-flex;align-items:center;gap:6px;' +
      'height:36px;padding:0 11px 0 9px;border:2px solid #181613;border-radius:999px;background:#fff8e6;color:#181613;' +
      'font:800 11px/1 Consolas,"Courier New",monospace;letter-spacing:.05em;cursor:pointer;' +
      'box-shadow:2px 3px 0 #181613;transition:transform .16s ease,background-color .16s ease}' +
      '#d2c-sound-toggle:hover{transform:translateY(-2px);background:#ffce21}' +
      '#d2c-sound-toggle:focus-visible{outline:3px solid #2589ff;outline-offset:3px}' +
      '#d2c-sound-toggle.is-muted{background:#ebe4d3;color:#5c5347;opacity:.88}' +
      '#d2c-sound-toggle svg{width:15px;height:15px;flex:none}' +
      '#d2c-sound-toggle .sfx-wave{transition:opacity .15s}' +
      '#d2c-sound-toggle .sfx-slash{display:none}' +
      '#d2c-sound-toggle.is-muted .sfx-wave{opacity:.18}' +
      '#d2c-sound-toggle.is-muted .sfx-slash{display:block}' +
      '@media(max-width:440px){#d2c-sound-toggle{right:10px;bottom:10px;width:36px;padding:0;justify-content:center}' +
      '#d2c-sound-toggle .d2c-sfx-lbl{display:none}}';
    document.head.appendChild(style);

    toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'd2c-sound-toggle';
    toggleBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>' +
      '<path class="sfx-wave" d="M15.5 8.5a5 5 0 0 1 0 7"/>' +
      '<path class="sfx-wave" d="M18.8 5.8a9 9 0 0 1 0 12.4"/>' +
      '<line class="sfx-slash" x1="21" y1="4" x2="14" y2="20" stroke="#b7271d" stroke-width="2.4"/>' +
      '</svg><span class="d2c-sfx-lbl">SFX ON</span>';
    toggleBtn.addEventListener('click', () => setMuted(!muted));
    document.body.appendChild(toggleBtn);
    updateToggleUi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountToggle, { once: true });
  } else {
    mountToggle();
  }

  // =========================================================================
  // 1. FUEL STATION — Rising petrol stream, pump hum, bubbles & 100% full ding
  // =========================================================================
  function playFuelFill(durationMs = 4100) {
    const ac = ensureContext(true);
    if (!ac) return;
    clearHandle(activeFuel);
    activeFuel.running = true;

    const now = ac.currentTime;
    const dur = Math.max(0.35, durationMs / 1000);
    const nb = getNoiseBuffer(ac);

    // Nozzle latch click at t=0
    const latchOsc = ac.createOscillator();
    const latchGain = ac.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(190, now);
    latchOsc.frequency.exponentialRampToValueAtTime(68, now + 0.065);
    latchGain.gain.setValueAtTime(0.32, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    latchOsc.connect(latchGain);
    latchGain.connect(master);
    latchOsc.start(now);
    latchOsc.stop(now + 0.09);

    // Mechanical fuel dispenser pump hum
    const pumpOsc = ac.createOscillator();
    const pumpLfo = ac.createOscillator();
    const pumpLfoGain = ac.createGain();
    const pumpFilter = ac.createBiquadFilter();
    const pumpGain = ac.createGain();

    pumpOsc.type = 'sawtooth';
    pumpOsc.frequency.setValueAtTime(56, now);
    pumpOsc.frequency.linearRampToValueAtTime(64, now + Math.max(0.2, dur - 0.12));

    pumpLfo.frequency.value = 9.5;
    pumpLfoGain.gain.value = 0.035;
    pumpLfo.connect(pumpLfoGain);

    pumpFilter.type = 'lowpass';
    pumpFilter.frequency.setValueAtTime(195, now);

    pumpGain.gain.setValueAtTime(0.001, now);
    pumpGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
    pumpGain.gain.setValueAtTime(0.14, now + Math.max(0.18, dur - 0.14));
    pumpGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    pumpLfoGain.connect(pumpGain.gain);
    pumpOsc.connect(pumpFilter);
    pumpFilter.connect(pumpGain);
    pumpGain.connect(master);
    pumpOsc.start(now);
    pumpLfo.start(now);
    pumpOsc.stop(now + dur + 0.02);
    pumpLfo.stop(now + dur + 0.02);
    activeFuel.nodes.push(pumpOsc, pumpLfo, pumpGain);

    // Liquid pour in glass cylinder — resonant bandpass sweeps upward as tank fills
    const liqSrc = ac.createBufferSource();
    liqSrc.buffer = nb;
    liqSrc.loop = true;

    const liqBand = ac.createBiquadFilter();
    liqBand.type = 'bandpass';
    liqBand.Q.value = 3.6;
    liqBand.frequency.setValueAtTime(210, now);
    liqBand.frequency.exponentialRampToValueAtTime(880, now + dur * 0.96);

    const liqGain = ac.createGain();
    liqGain.gain.setValueAtTime(0.001, now);
    liqGain.gain.linearRampToValueAtTime(0.38, now + 0.16);
    liqGain.gain.linearRampToValueAtTime(0.44, now + dur * 0.85);
    liqGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    liqSrc.connect(liqBand);
    liqBand.connect(liqGain);
    liqGain.connect(master);
    liqSrc.start(now);
    liqSrc.stop(now + dur + 0.02);
    activeFuel.nodes.push(liqSrc, liqGain);

    // Rhythmic liquid bubble glugs tracking rising level
    const bubbleCount = Math.max(2, Math.floor((dur * 1000) / 145));
    for (let i = 0; i < bubbleCount; i++) {
      const progress = i / bubbleCount;
      const offsetMs = i * 140 + (Math.random() * 45);
      if (offsetMs >= dur * 1000 - 110) break;
      const tid = setTimeout(() => {
        if (!activeFuel.running || muted || !ctx) return;
        const bt = ctx.currentTime;
        const bOsc = ctx.createOscillator();
        const bGain = ctx.createGain();
        const fStart = 210 + progress * 340 + (Math.random() * 65);
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(fStart, bt);
        bOsc.frequency.exponentialRampToValueAtTime(fStart * 1.95, bt + 0.068);
        bGain.gain.setValueAtTime(0.001, bt);
        bGain.gain.linearRampToValueAtTime(0.095, bt + 0.012);
        bGain.gain.exponentialRampToValueAtTime(0.001, bt + 0.085);
        bOsc.connect(bGain);
        bGain.connect(master);
        bOsc.start(bt);
        bOsc.stop(bt + 0.095);
      }, offsetMs);
      activeFuel.timers.push(tid);
    }
  }

  function playFuelComplete() {
    clearHandle(activeFuel);
    const ac = ensureContext(false);
    if (!ac) return;
    const t = ac.currentTime;

    // Nozzle auto-shutoff metallic clunk
    const clunk = ac.createOscillator();
    const clunkGain = ac.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(160, t);
    clunk.frequency.exponentialRampToValueAtTime(52, t + 0.08);
    clunkGain.gain.setValueAtTime(0.32, t);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    clunk.connect(clunkGain);
    clunkGain.connect(master);
    clunk.start(t);
    clunk.stop(t + 0.1);

    // Vintage petrol-pump bell ding at 100%
    [1046.5, 2093].forEach((freq, idx) => {
      const bell = ac.createOscillator();
      const bGain = ac.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, t + 0.04);
      bGain.gain.setValueAtTime(0.001, t + 0.04);
      bGain.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.07, t + 0.052);
      bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.54);
      bell.connect(bGain);
      bGain.connect(master);
      bell.start(t + 0.04);
      bell.stop(t + 0.56);
    });
  }

  function stopFuel() {
    clearHandle(activeFuel);
  }

  // =========================================================================
  // 2. ENGINE SERVICE — Turbofan spool-up + mechanical ratchet & air tools
  // =========================================================================
  function playRatchetBurst(clicks = 5, baseFreq = 2600) {
    const ac = ensureContext(false);
    if (!ac) return;
    const nb = getNoiseBuffer(ac);
    for (let i = 0; i < clicks; i++) {
      const t = ac.currentTime + i * 0.048;
      const src = ac.createBufferSource();
      src.buffer = nb;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(baseFreq + (i % 2) * 420, t);
      bp.Q.value = 3.2;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + 0.035);
    }
  }

  function playWrenchClink(pitch = 1620) {
    const ac = ensureContext(false);
    if (!ac) return;
    const t = ac.currentTime;
    [1, 1.49].forEach((mult, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch * mult, t);
      g.gain.setValueAtTime(idx === 0 ? 0.14 : 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  function playEngineStart() {
    const ac = ensureContext(true);
    if (!ac) return;
    clearHandle(activeEngine);
    activeEngine.running = true;

    const now = ac.currentTime;
    const total = 5.45;
    const nb = getNoiseBuffer(ac);

    // 1) Turbofan jet intake airflow roar
    const jetSrc = ac.createBufferSource();
    jetSrc.buffer = nb;
    jetSrc.loop = true;

    const jetFilter = ac.createBiquadFilter();
    jetFilter.type = 'bandpass';
    jetFilter.Q.value = 1.4;
    jetFilter.frequency.setValueAtTime(125, now);
    jetFilter.frequency.exponentialRampToValueAtTime(920, now + 3.8);
    jetFilter.frequency.exponentialRampToValueAtTime(420, now + total);

    const jetGain = ac.createGain();
    jetGain.gain.setValueAtTime(0.001, now);
    jetGain.gain.linearRampToValueAtTime(0.22, now + 0.55);
    jetGain.gain.linearRampToValueAtTime(0.32, now + 3.6);
    jetGain.gain.exponentialRampToValueAtTime(0.001, now + total);

    jetSrc.connect(jetFilter);
    jetFilter.connect(jetGain);
    jetGain.connect(master);
    jetSrc.start(now);
    jetSrc.stop(now + total + 0.04);
    activeEngine.nodes.push(jetSrc, jetGain);

    // 2) Aircraft compressor blade whine (spooling up in pitch)
    const spoolOsc = ac.createOscillator();
    const whineOsc = ac.createOscillator();
    const spoolFilter = ac.createBiquadFilter();
    const spoolGain = ac.createGain();

    spoolOsc.type = 'sawtooth';
    spoolOsc.frequency.setValueAtTime(72, now);
    spoolOsc.frequency.exponentialRampToValueAtTime(265, now + 3.7);
    spoolOsc.frequency.exponentialRampToValueAtTime(140, now + total);

    whineOsc.type = 'sine';
    whineOsc.frequency.setValueAtTime(290, now);
    whineOsc.frequency.exponentialRampToValueAtTime(1380, now + 3.7);
    whineOsc.frequency.exponentialRampToValueAtTime(660, now + total);

    spoolFilter.type = 'lowpass';
    spoolFilter.frequency.setValueAtTime(1500, now);

    spoolGain.gain.setValueAtTime(0.001, now);
    spoolGain.gain.linearRampToValueAtTime(0.09, now + 0.45);
    spoolGain.gain.linearRampToValueAtTime(0.13, now + 3.7);
    spoolGain.gain.exponentialRampToValueAtTime(0.001, now + total);

    spoolOsc.connect(spoolFilter);
    whineOsc.connect(spoolFilter);
    spoolFilter.connect(spoolGain);
    spoolGain.connect(master);
    spoolOsc.start(now);
    whineOsc.start(now);
    spoolOsc.stop(now + total + 0.04);
    whineOsc.stop(now + total + 0.04);
    activeEngine.nodes.push(spoolOsc, whineOsc, spoolGain);

    // Step 0 work sounds right at click
    playWrenchClink(1540);
    activeEngine.timers.push(setTimeout(() => {
      if (activeEngine.running) playRatchetBurst(6, 2600);
    }, 180));
  }

  function playEngineStep(step) {
    if (!activeEngine.running || !ensureContext(false)) return;
    if (step === 1) {
      playRatchetBurst(5, 3100);
    } else if (step === 2) {
      playWrenchClink(1840);
      activeEngine.timers.push(setTimeout(() => {
        if (activeEngine.running) playRatchetBurst(5, 2400);
      }, 150));
    } else if (step === 3) {
      playWrenchClink(2040);
      activeEngine.timers.push(setTimeout(() => {
        if (activeEngine.running) playWrenchClink(2240);
      }, 130));
    }
  }

  function playEngineComplete() {
    clearHandle(activeEngine);
    const ac = ensureContext(false);
    if (!ac) return;
    const t = ac.currentTime;
    const nb = getNoiseBuffer(ac);

    // Confident post-tuneup thrust burst
    const jet = ac.createBufferSource();
    jet.buffer = nb;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, t);
    bp.frequency.exponentialRampToValueAtTime(1150, t + 0.22);
    bp.frequency.exponentialRampToValueAtTime(280, t + 0.62);
    bp.Q.value = 1.6;
    const jg = ac.createGain();
    jg.gain.setValueAtTime(0.001, t);
    jg.gain.linearRampToValueAtTime(0.28, t + 0.09);
    jg.gain.exponentialRampToValueAtTime(0.001, t + 0.64);
    jet.connect(bp);
    bp.connect(jg);
    jg.connect(master);
    jet.start(t);
    jet.stop(t + 0.66);

    // Cockpit clearance two-tone chime
    [523.25, 783.99].forEach((f, idx) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + idx * 0.11);
      g.gain.setValueAtTime(0.001, t + idx * 0.11);
      g.gain.linearRampToValueAtTime(0.14, t + idx * 0.11 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.11 + 0.28);
      o.connect(g);
      g.connect(master);
      o.start(t + idx * 0.11);
      o.stop(t + idx * 0.11 + 0.3);
    });
  }

  function stopEngine() {
    clearHandle(activeEngine);
  }

  // =========================================================================
  // 3. ESSENTIAL FLIGHT, PAINT, AD STUDIO & CARD SOUNDS
  // =========================================================================
  function playJetFlyby() {
    const ac = ensureContext(true);
    if (!ac) return;
    const t = ac.currentTime;
    const nb = getNoiseBuffer(ac);

    // Doppler jet flyover + chocks lock thud
    const src = ac.createBufferSource();
    src.buffer = nb;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.9;
    bp.frequency.setValueAtTime(980, t);
    bp.frequency.exponentialRampToValueAtTime(220, t + 0.85);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.24);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.92);

    const turbine = ac.createOscillator();
    const tg = ac.createGain();
    turbine.type = 'sine';
    turbine.frequency.setValueAtTime(640, t);
    turbine.frequency.exponentialRampToValueAtTime(240, t + 0.85);
    tg.gain.setValueAtTime(0.001, t);
    tg.gain.linearRampToValueAtTime(0.09, t + 0.2);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.86);
    turbine.connect(tg);
    tg.connect(master);
    turbine.start(t);
    turbine.stop(t + 0.88);
  }

  function playWindGust() {
    const ac = ensureContext(true);
    if (!ac) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.1;
    bp.frequency.setValueAtTime(320, t);
    bp.frequency.exponentialRampToValueAtTime(920, t + 0.18);
    bp.frequency.exponentialRampToValueAtTime(260, t + 0.52);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.57);
  }

  function playSlap() {
    // Only fires cleanly when unlocked (e.g. manual slap click/tap)
    const ac = ensureContext(false);
    if (!ac) return;
    const t = ac.currentTime;

    // Punchy chappal leather whip + comic bass thump
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const hp = ac.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1850, t);
    hp.Q.value = 0.9;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.45, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(master);
    src.start(t);
    src.stop(t + 0.095);

    const thud = ac.createOscillator();
    const tg = ac.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(165, t);
    thud.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    tg.gain.setValueAtTime(0.36, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    thud.connect(tg);
    tg.connect(master);
    thud.start(t);
    thud.stop(t + 0.13);
  }

  let lastSprayAt = 0;
  function playPaintSpray(pct = 50, fromClick = false) {
    const ac = ensureContext(fromClick);
    if (!ac) return;
    const nowMs = performance.now();
    if (!fromClick && nowMs - lastSprayAt < 90) return;
    lastSprayAt = nowMs;

    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(2100 + pct * 14, t);
    const g = ac.createGain();
    const dur = fromClick ? 0.22 : 0.08;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(fromClick ? 0.17 : 0.085, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function playToggleSwitch(fromGesture = true) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(680, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.028);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.035);
  }

  function playAlarmBlip() {
    const ac = ensureContext(true);
    if (!ac) return;
    const t = ac.currentTime;
    [0, 0.1].forEach(off => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420, t + off);
      o.frequency.linearRampToValueAtTime(340, t + off + 0.07);
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(0.11, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.08);
      o.connect(lp);
      lp.connect(g);
      g.connect(master);
      o.start(t + off);
      o.stop(t + off + 0.085);
    });
  }

  function playClearChime() {
    const ac = ensureContext(true);
    if (!ac) return;
    const t = ac.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t + i * 0.075);
      g.gain.setValueAtTime(0.13, t + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.22);
      o.connect(g);
      g.connect(master);
      o.start(t + i * 0.075);
      o.stop(t + i * 0.075 + 0.24);
    });
  }

  // Hover-safe effects (only play if context is already active OR explicit click/tap)
  function playScannerBeep(fromGesture = false) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(2150, t);
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.095);
  }

  function playClapper(fromGesture = false) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.Q.value = 1.8;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.06);
  }

  function playShutter(fromGesture = false) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.04);
  }

  function playPop(fromGesture = true) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(720, t + 0.065);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.09);
  }

  function playStampThump(fromGesture = false) {
    const ac = ensureContext(fromGesture);
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.08);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.1);
  }

  function playCardFlip(open = true) {
    const ac = ensureContext(true);
    if (!ac) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(open ? 1200 : 1900, t);
    bp.frequency.exponentialRampToValueAtTime(open ? 2200 : 1000, t + 0.06);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    src.connect(bp);
    bp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + 0.07);
  }

  window.D2CFlightAudio = {
    fuelFill: playFuelFill,
    fuelComplete: playFuelComplete,
    stopFuel,
    engineStart: playEngineStart,
    engineStep: playEngineStep,
    engineComplete: playEngineComplete,
    stopEngine,
    jetFlyby: playJetFlyby,
    windGust: playWindGust,
    slap: playSlap,
    paintSpray: playPaintSpray,
    toggleSwitch: playToggleSwitch,
    alarmBlip: playAlarmBlip,
    clearChime: playClearChime,
    scannerBeep: playScannerBeep,
    clapper: playClapper,
    shutter: playShutter,
    pop: playPop,
    stampThump: playStampThump,
    cardFlip: playCardFlip,
    stopAll,
    isMuted: () => muted,
    setMuted
  };
})();
