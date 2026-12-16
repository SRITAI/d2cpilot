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

    },
    Google:{
      desc:'We match Search and Shopping ads to the words buyers use. Then we check which searches lead to orders.',

    },
    Amazon:{
      desc:'We target relevant searches and competing product pages, then check ad spending against orders for each product.',

    }
  };
  const studio=$('.studio'),flip=$('#flip'),display=studio.querySelector('.mock');
  const channels=[...document.querySelectorAll('[data-channel]')];
  const image='<img decoding="async" width="1000" height="1500" src="assets/dress/lilac.png" alt="">';
  const price='₹2,750';
  function visual(kind){return '<div class="look '+kind+'">'+image+'</div>'}
  const badge='<i class="atelier"><img width="164" height="164" decoding="async" src="assets/dress/ta-mark.webp" alt=""></i>';
  const layouts={
    Meta:bad=>'<div class="insta">'+badge+'<div><b>tomberamoureuxin</b><small>Sponsored</small></div><b>•••</b></div>'+
      (bad?'<div class="noise">SALE!!!'+visual('tiny')+'<span>HURRY!!!</span></div>':
      '<div class="editorial">'+image+'<div>THE<br><em>Lavender</em><br>EDIT</div></div>')+
      '<div class="shopstrip">'+(bad?'Learn more':'Shop now')+'<b>›</b></div>'+
      '<div class="social">♡　○　➤ <span>⚐</span></div><div class="caption"><b>tomberamoureuxin</b> '+(bad?'DM for price!!!':'Celestial Lavender Lace Mini · '+price)+'</div>',
    Google:bad=>'<div class="wordmark"><b>G</b><b>o</b><b>o</b><b>g</b><b>l</b><b>e</b></div><div class="query">⚲　lavender lace mini dress</div><div class="categories">All　 Images　 Shopping</div><div class="searchcopy"><b>Sponsored results</b><div class="insta">'+badge+'<div>Tomber Amoureux<small>tomberamoureux.in</small></div><b>⋮</b></div>'+
      visual('thumb')+'<div class="result">'+(bad?'Buy Dresses Online':'Celestial Lavender Lace Dream Mini Dress – '+price)+'</div><p>'+(bad?'Best deals. Click now!':'Floral lace, slim straps and a scalloped hem. Sizes XS–L.')+'</p><div class="siteline">'+(bad?'More info':'Shop your size')+'　›</div><div class="siteline">'+(bad?'Home':'Delivery & returns')+'　›</div></div>',
    Amazon:bad=>'<div class="market"><div class="query">⚲　lavender lace mini dress</div>⌖　Deliver to Gurugram</div><div class="results">Results <small>Filters ⌄</small></div>'+visual('product')+'<div class="listing"><small>Sponsored ⓘ</small><b>TOMBER AMOUREUX</b>'+(bad?'NEW STYLE PARTY ITEM 004':'Celestial Lavender Lace Dream Mini Dress')+'<strong>'+price+'</strong><div class="basket">Add to cart</div></div>'
  };
  let platform;
  function comparison(bad){
    flip.setAttribute('aria-pressed',String(bad));
    flip.textContent=bad?'Fix this mess':'Show bad ad';
    display.classList.toggle('bad-look',bad);
    display.innerHTML='<div class="fashion"><div class="signal">9:41<i></i>▴ ▰</div>'+layouts[platform](bad)+'<div class="illustrative">DEMO · '+(bad?'BAD AD':'IMPROVED AD')+'</div></div>';
    display.setAttribute('aria-label',platform+' demo. '+(bad?({Meta:'Cluttered sale text and tiny picture',Google:'Generic search copy and cropped thumbnail',Amazon:'Poorly lit photo and vague title'})[platform]:'Tomber Amoureux Celestial Lavender Lace Dream Mini Dress, '+price));
    $('#channel-desc').textContent=bad?({Meta:'The sale is huge. The dress is practically invisible.',Google:'They searched for lavender lace. We gave them every dress on earth.',Amazon:'A mystery photo and a product code. Who needs customers?'})[platform]:campaigns[platform].desc;
  }
  function select(p){
    platform=p;
    studio.dataset.platform=p;
    channels.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.channel===p)));
    $('#channel-title').textContent=p+' Ads';
    $('#run-ads').href=Brief.link(p);
    comparison(false);
  }
  for(const b of channels)b.addEventListener('click',()=>select(b.dataset.channel));
  select(Brief.channel(new URLSearchParams(location.search).get('platform'))||'Meta');
  flip.addEventListener('click',()=>comparison(flip.getAttribute('aria-pressed')!=='true'));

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
        window.D2CFlightAudio?.scannerBeep(touch);
        later(reduced.matches ? 0 : 440,() => {card.classList.add('is-stamped'); window.D2CFlightAudio?.stampThump(touch);});
      } else if (stage === 'aivideo') {
        const tc = card.querySelector('.aivideo-rec-tc');
        tc.textContent = '00:00:01';
        if (!reduced.matches) {
          card.dataset.aiPhase = 'open';
          later(180,() => {card.dataset.aiPhase = 'clap'; window.D2CFlightAudio?.clapper(false);});
          later(340,() => {card.dataset.aiPhase = 'flash'; window.D2CFlightAudio?.shutter(false);});
          later(700,() => card.dataset.aiPhase = 'rec');
          for(let n=2;n<=4;n++) later(700+(n-1)*1000,() => tc.textContent = '00:00:0'+n);
        } else card.dataset.aiPhase = 'rec';
      } else {
        window.D2CFlightAudio?.toggleSwitch(touch);
        if (reduced.matches) card.dataset.webdevStage = '4';
        else {
          [0,280,560,950].forEach((ms,n) => later(ms,() => card.dataset.webdevStage = String(n+1)));
          later(560,() => window.D2CFlightAudio?.pop(false));
        }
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
      item.addEventListener('click',() => {layer.classList.add('is-popped'); window.D2CFlightAudio?.pop(true);});
      layer.addEventListener('animationend',() => layer.classList.remove('is-popped'));
    }
  }

  // Services nav + "WE FLY D2C BRANDS." viewport reveal & subtle sound triggers
  const deckHead = $('#deck .deck-head');
  if (deckHead) {
    const showDeck = () => {
      deckHead.classList.remove('deck-armed');
      deckHead.classList.add('is-revealed');
    };
    if (!reduced.matches && 'IntersectionObserver' in window) {
      const r = deckHead.getBoundingClientRect();
      if (r.top < innerHeight * 0.92 && r.bottom > 0) {
        deckHead.classList.add('deck-armed');
        requestAnimationFrame(() => requestAnimationFrame(showDeck));
      } else {
        deckHead.classList.add('deck-armed');
        const io = new IntersectionObserver(entries => {
          if (entries.some(en => en.isIntersecting)) {
            showDeck();
            io.disconnect();
          }
        }, { threshold: 0.14 });
        io.observe(deckHead);
      }
    } else {
      showDeck();
    }
  }
  $('#services.flightbar')?.addEventListener('click', e => {
    if (e.target.closest('a')) window.D2CFlightAudio?.toggleSwitch(true);
  });
  $('.deck-work-ticket')?.addEventListener('click', () => {
    window.D2CFlightAudio?.cardFlip(true);
  });
})();
