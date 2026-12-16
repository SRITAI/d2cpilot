/* D2C Airlines · passenger manifest */
(() => {
  const root = document.getElementById('brands');
  if (!root || root.dataset.ready || !window.D2CPilotBrands?.length) return;

  const entries = [...new Map(window.D2CPilotBrands.map(item => [item.id, item])).values()];
  entries.sort((a, b) => Number(b.featured) - Number(a.featured) || a.order - b.order);
  const find = selector => root.querySelector(selector);
  const grid = find('.mf-grid');
  const fold = find('#mf-fold');
  const tools = find('.mf-tools');
  const search = find('#mf-search');
  const toggle = find('.mf-toggle');
  const close = find('.mf-close');
  const more = find('.mf-hint');
  const status = find('.mf-status');
  const matches = find('.mf-matches');
  const empty = find('.mf-empty');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 639px)');
  const tablet = matchMedia('(max-width: 1023px)');
  const capacity = () => mobile.matches ? 6 : tablet.matches ? 8 : 12;
  const normalise = text => text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
  let expanded = false;
  let animation = null;

  const logos = entries.map(brand => {
    const item = document.createElement('li');
    item.dataset.key = normalise(brand.name + ' ' + brand.id + ' ' + (brand.aliases || ''));
    const image = new Image(brand.width, brand.height);
    image.alt = brand.name;
    image.decoding = 'async';
    image.loading = 'lazy';
    image.addEventListener('error', () => { item.textContent = brand.name; });
    image.src = brand.logo;
    item.append(image);
    grid.append(item);
    return item;
  });

  function updateList() {
    const query = expanded ? normalise(search.value) : '';
    const limit = capacity();
    let count = 0;
    logos.forEach((item, index) => {
      const visible = expanded ? item.dataset.key.includes(query) : index < limit;
      item.hidden = !visible;
      if (visible) count++;
    });
    empty.hidden = count > 0;
    tools.hidden = !expanded;
    toggle.hidden = logos.length <= limit;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.querySelector('span').textContent = expanded ? 'Show fewer brands' : 'Show all brands';
    toggle.querySelector('b').textContent = expanded ? '↑' : '↓';
    more.hidden = expanded || toggle.hidden;
    status.textContent = count + ' of ' + logos.length + ' brands on board';
    matches.textContent = count + ' / ' + logos.length;
    root.classList.toggle('mf-open', expanded);
  }

  function jumpTo(element) {
    const top = document.querySelector('#masthead')?.getBoundingClientRect().height || 0;
    const y = element.getBoundingClientRect().top;
    if (y < top || y > innerHeight * .6) {
      window.scrollBy({top: y - top - 20, behavior: 'instant'});
    }
  }

  function stopFold() {
    animation?.cancel();
    animation = null;
    fold.classList.remove('mf-moving');
  }

  function changeState(open) {
    const height = fold.offsetHeight;
    stopFold();
    expanded = open;
    search.value = '';
    if (!open) {
      toggle.focus({preventScroll: true});
      jumpTo(grid);
    }
    updateList();
    const target = fold.offsetHeight;
    if (open) {
      jumpTo(tools);
      if (toggle.matches(':focus-visible')) search.focus({preventScroll:true});
    }
    if (reduced.matches || !fold.animate || height === target) return;

    if (!open && height > target) {
      // Keep the paper and lower rows visible as the fold travels upward.
      logos.forEach(item => { item.hidden = false; });
    }
    fold.classList.add('mf-moving');
    animation = fold.animate([{height: height+'px'}, {height: target+'px'}], {
      duration: open ? 670 : 470, easing:'cubic-bezier(.22,1,.36,1)'
    });
    if (open) {
      const cols = capacity() === 6 ? 2 : capacity()/2;
      logos.slice(capacity()).forEach((item, i) => {
        item.animate([{opacity:0,transform:'translateY(-9px)'},{opacity:1,transform:'none'}], {
          duration:220, delay: Math.floor(i/cols)*40,fill:'backwards',easing:'ease-out'
        });
      });
    }
    animation.onfinish = () => {
      animation = null;
      fold.classList.remove('mf-moving');
      updateList();
    };
  }
  toggle.addEventListener('click', () => changeState(!expanded));
  close.addEventListener('click', () => changeState(false));
  search.addEventListener('input', () => { stopFold(); updateList(); });
  [mobile,tablet,reduced].forEach(media => media.addEventListener('change', () => {
    stopFold();
    if (logos.length <= capacity()) expanded = false;
    updateList();
  }));
  root.dataset.ready = 'true';
  root.hidden = false;
  find('.mf-number').textContent = logos.length + ' brands';
  updateList();
  if (location.hash === '#brands') {
    // Align a direct visit or a ticket return once the header and type have settled.
    window.addEventListener('load', () => {
      if (location.hash === '#brands') root.scrollIntoView({behavior:'instant',block:'start'});
    }, {once:true});
  }
  if ('IntersectionObserver' in window && !reduced.matches) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      root.classList.add('mf-arrived');
      observer.disconnect();
    }, {rootMargin:'0px 0px -10% 0px'});
    observer.observe(root);
  }
})();
