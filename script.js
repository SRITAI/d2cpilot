(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const menu = $('#menu'), burger = $('.burger'), picker = $('.picker');
  function expand(open) {
    menu.classList.toggle('expanded',open);
    burger.setAttribute('aria-expanded',String(open));
    burger.setAttribute('aria-label',open ? 'Close menu' : 'Open menu');
    if (!open) picker.open = false;
  }
  burger.addEventListener('click',() => {
    const open = !menu.classList.contains('expanded');
    expand(open);
    if (open) picker.querySelector('summary').focus();
  });
  document.addEventListener('click',event => {
    if (!event.target.closest('.burger,.picker') || event.target.closest('a')) expand(false);
  });
  document.addEventListener('focusin',event => {
    if (!event.target.closest('.picker')) picker.open = false;
    if (!event.target.closest('#menu,.burger')) expand(false);
  });
  document.addEventListener('keydown',event => {
    if (event.key !== 'Escape') return;
    if (picker.open) {picker.open = false; picker.querySelector('summary').focus();}
    else if (menu.classList.contains('expanded')) {expand(false); burger.focus();}
  });
  matchMedia('(max-width:720px)').addEventListener('change',() => expand(false));
  const navTargets = [...document.querySelectorAll('#menu [data-nav-key]')];
  function setActiveNav(key) {
    navTargets.forEach(el => el.classList.toggle('is-active', el.dataset.navKey === key));
  }
  for (const el of navTargets) {
    el.addEventListener('click', ev => {
      if (ev.target.closest('a')) setActiveNav(el.dataset.navKey);
    });
  }
  const batt = $('#batt-widget'), segs = [...document.querySelectorAll('#batt-leds .batt-seg')];
  const digitWrap = $('#batt-digits'), digits = [$('#batt-d0'), $('#batt-d1'), $('#batt-d2')];
  const SEG_MAP = {
    '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
    '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'
  };
  function drawDigit(group, char) {
    if (!group) return;
    if (!char) {group.classList.add('is-blank'); return;}
    group.classList.remove('is-blank');
    const mask = SEG_MAP[char] || '';
    for (const poly of group.children) {
      const segName = poly.classList[1];
      poly.classList.toggle('on', mask.includes(segName));
    }
  }
  let prevPct = -1, rafId = 0;
  function updateBattery() {
    rafId = 0;
    const doc = document.documentElement;
    const max = Math.max(0, doc.scrollHeight - innerHeight);
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    const pct = Math.round(p <= 0.5 ? 10 + 80 * p : 100 * p);
    const lit = Math.max(1, Math.min(10, Math.round(pct / 10)));
    const band = pct <= 25 ? 'red' : pct <= 60 ? 'amber' : 'green';
    if (pct !== prevPct && batt) {
      batt.dataset.band = band;
      batt.setAttribute('aria-valuenow', String(pct));
      batt.setAttribute('aria-valuetext', pct + '%');
      segs.forEach((s, idx) => s.classList.toggle('is-lit', idx < lit));
      const str = String(pct).padStart(3, ' ');
      if (digitWrap) digitWrap.classList.toggle('is-2d', pct < 100);
      drawDigit(digits[0], str[0] === ' ' ? '' : str[0]);
      drawDigit(digits[1], str[1]);
      drawDigit(digits[2], str[2]);
      if (pct === 100 && prevPct !== -1 && prevPct < 100 && !reduced.matches) {
        batt.classList.remove('is-full-pulse');
        void batt.offsetWidth;
        batt.classList.add('is-full-pulse');
      } else if (pct < 100) {
        batt.classList.remove('is-full-pulse');
      }
      prevPct = pct;
    }
    const y = scrollY + 140;
    const procTop = $('#process')?.offsetTop ?? 1e9;
    const faqTop = $('#faq')?.offsetTop ?? 1e9;
    const contactTop = $('#contact')?.offsetTop ?? 1e9;
    if (y >= contactTop - 120) setActiveNav('contact');
    else if (y >= faqTop) setActiveNav('faq');
    else if (y >= procTop) setActiveNav('process');
    else setActiveNav('ads');
  }
  function scheduleCharge() {
    if (!rafId) rafId = requestAnimationFrame(updateBattery);
  }
  addEventListener('scroll', scheduleCharge, {passive: true});
  addEventListener('resize', scheduleCharge);
  if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleCharge).observe(document.body);
  updateBattery();
  $('#year').textContent = new Date().getFullYear();
  const campaigns = {
    Meta:{
      desc:'We test the opening shot, offer and audience across Instagram and Facebook to find what drives purchases.',
      format:'Instagram  /  Reel',pitch:'Mazboot jod.\nStops the scroll.',offer:'Fevicol · Bonds harder than cheap ROAS',note:'Show the\nproduct first!'
    },
    Google:{
      desc:'We match Search and Shopping ads to the words buyers use. Then we check which searches lead to orders.',
      format:'Google  /  Search',pitch:'Fevicol Mazboot Jod – Ultra Hold Foil Pack',offer:'Zero breakage. Engineered for heavy brand commitment.',note:'Match the\nsearch!'
    },
    Amazon:{
      desc:'We target relevant searches and competing product pages, then check ad spending against orders for each product.',
      format:'Amazon  /  Sponsored',pitch:'Fevicol Protection | 1 × Heavy-Duty Pack',offer:'Add to cart',note:'Make the\npack clear!'
    }
  };
  const studio = $('.studio'), flip = $('#flip');
  const channels = [...document.querySelectorAll('[data-channel]')];
  let platform;
  function comparison(weak) {
    $('.good').hidden = weak;
    $('.weak').hidden = !weak;
    flip.setAttribute('aria-pressed',String(weak));
    flip.textContent = weak ? 'See the improved ad ↻' : 'See the weak ad ↻';
    $('#sample-label').textContent = weak ? 'Generic ad' : 'Sample ad';
    $('#note').textContent = weak ? 'Where’s the\nproduct?' : campaigns[platform].note;
    $('.mock').setAttribute('aria-label',weak ? 'Generic sale ad without a product' : platform + ' sample ad. ' + campaigns[platform].pitch + '. ' + campaigns[platform].offer);
  }
  function select(p) {
    platform = p;
    const ad = campaigns[p];
    channels.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.channel === p)));
    studio.dataset.platform = p;
    $('#channel-title').textContent = p + ' Ads';
    $('#channel-desc').textContent = ad.desc;
    for (const key of ['format','pitch','offer']) $('#' + key).textContent = ad[key];
    $('#run-ads').href = Brief.link(p);
    comparison(false);
  }
  for (const button of channels) button.addEventListener('click',() => select(button.dataset.channel));
  select(Brief.channel(new URLSearchParams(location.search).get('platform')) || 'Meta');
  flip.addEventListener('click',() => comparison($('.weak').hidden));
  // Use a short, cancellable sequence only while a card is being explored.
  for (const card of document.querySelectorAll('.svc-interactive-card')) {
    const timers = [];
    const later = (ms,fn) => timers.push(setTimeout(fn,ms));
    const stage = card.dataset.serviceCard;
    function reset() {
      timers.splice(0).forEach(clearTimeout);
      card.classList.remove('is-active','is-scanning','is-stamped');
      delete card.dataset.aiPhase;
      delete card.dataset.webdevStage;
    }
    function enter(touch=false) {
      if (card.classList.contains('is-active') && !touch) return;
      reset();
      card.classList.add('is-active');
      if (stage === 'qcom') {
        card.classList.add('is-scanning');
        later(reduced.matches ? 0 : 440,() => card.classList.add('is-stamped'));
      } else if (stage === 'aivideo') {
        const tc = card.querySelector('.aivideo-rec-tc');
        tc.textContent = '00:00:01';
        if (!reduced.matches) {
          card.dataset.aiPhase = 'open';
          later(180,() => card.dataset.aiPhase = 'clap');
          later(340,() => card.dataset.aiPhase = 'flash');
          later(700,() => card.dataset.aiPhase = 'rec');
          for(let n=2;n<=4;n++) later(700+(n-1)*1000,() => tc.textContent = '00:00:0'+n);
        } else card.dataset.aiPhase = 'rec';
      } else {
        if (reduced.matches) card.dataset.webdevStage = '4';
        else [0,280,560,950].forEach((ms,n) => later(ms,() => card.dataset.webdevStage = String(n+1)));
      }
      if (touch) later(3700,reset);
    }
    card.addEventListener('pointerenter',e => {if(e.pointerType === 'mouse') enter();});
    card.addEventListener('pointerleave',e => {if(e.pointerType === 'mouse' && !card.matches(':focus-within')) reset();});
    card.addEventListener('pointerup',e => {
      if (e.pointerType !== 'mouse' && !e.target.closest('a')) enter(true);
    });
    card.addEventListener('focusin',() => enter());
    card.addEventListener('focusout',e => {if(!card.contains(e.relatedTarget)) reset();});
    for (const item of card.querySelectorAll('[data-produce]')) {
      const layer = card.querySelector('[data-produce-img="' + item.dataset.produce + '"]');
      item.addEventListener('click',() => layer.classList.add('is-popped'));
      layer.addEventListener('animationend',() => layer.classList.remove('is-popped'));
    }
  }
})();
