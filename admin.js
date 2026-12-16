/* D2CPilot Control Tower — Admin Frontend Application */
(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const state = {
    tickets: [],
    brands: [],
    siteData: null,
    health: null,
    dbSource: '—',
    activeBookingId: null
  };

  let toastTimer = 0;
  function showToast(msg) {
    const el = $('#adm-toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  async function api(action, { method = 'GET', body = null } = {}) {
    const opts = {
      method,
      credentials: 'same-origin',
      headers: {}
    };
    if (body !== null && method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify({ ...body, action });
    }
    const url = method === 'GET' ? `/api/admin?action=${encodeURIComponent(action)}` : '/api/admin';
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // ---------------------------------------------------------------------------
  // Authentication Flow
  // ---------------------------------------------------------------------------
  async function checkSession() {
    try {
      const info = await api('session');
      if (info.authenticated) {
        $('#adm-login-gate').hidden = true;
        $('#adm-dashboard').hidden = false;
        $('#adm-db-pill').hidden = false;
        $('#adm-refresh-btn').hidden = false;
        $('#adm-logout-btn').hidden = false;
        await loadDashboard();
        return;
      }

      $('#adm-dashboard').hidden = true;
      $('#adm-login-gate').hidden = false;
      $('#adm-db-pill').hidden = true;
      $('#adm-refresh-btn').hidden = true;
      $('#adm-logout-btn').hidden = true;

      if (info.mode === 'local_dev') {
        $('#adm-user-wrap').hidden = true;
        $('#adm-pw-wrap').hidden = true;
        $('#adm-login-submit').hidden = true;
        $('#adm-local-dev-btn').hidden = false;
        $('#adm-login-hint').textContent = 'Running on 127.0.0.1 local dev mode. Set ADMIN_PASSWORD in .env to require credentials.';
      } else if (info.mode === 'password') {
        $('#adm-user-wrap').hidden = !info.requiresUsername;
        $('#adm-username-input').required = Boolean(info.requiresUsername);
        $('#adm-pw-wrap').hidden = false;
        $('#adm-login-submit').hidden = false;
        $('#adm-login-submit').disabled = false;
        $('#adm-local-dev-btn').hidden = true;
        $('#adm-login-hint').textContent = info.requiresUsername
          ? 'Sign in with your crew username and admin passcode.'
          : 'Protected by ADMIN_PASSWORD server environment variable.';
      } else {
        $('#adm-user-wrap').hidden = true;
        $('#adm-pw-wrap').hidden = false;
        $('#adm-login-submit').disabled = true;
        $('#adm-local-dev-btn').hidden = true;
        $('#adm-login-error').textContent = 'ADMIN_PASSWORD is not configured on this server.';
        $('#adm-login-error').hidden = false;
      }
    } catch (err) {
      $('#adm-login-gate').hidden = false;
      $('#adm-login-error').textContent = err.message;
      $('#adm-login-error').hidden = false;
    }
  }

  $('#adm-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('#adm-login-error').hidden = true;
    try {
      await api('login', {
        method: 'POST',
        body: {
          username: $('#adm-username-input') ? $('#adm-username-input').value : '',
          password: $('#adm-password-input').value
        }
      });
      if ($('#adm-username-input')) $('#adm-username-input').value = '';
      $('#adm-password-input').value = '';
      await checkSession();
    } catch (err) {
      $('#adm-login-error').textContent = err.message;
      $('#adm-login-error').hidden = false;
    }
  });

  $('#adm-local-dev-btn').addEventListener('click', async () => {
    $('#adm-login-error').hidden = true;
    try {
      await api('login', { method: 'POST', body: { localDev: true } });
      await checkSession();
    } catch (err) {
      $('#adm-login-error').textContent = err.message;
      $('#adm-login-error').hidden = false;
    }
  });

  $('#adm-logout-btn').addEventListener('click', async () => {
    await api('logout', { method: 'POST', body: {} });
    await checkSession();
  });

  $('#adm-refresh-btn').addEventListener('click', async () => {
    await loadDashboard();
    showToast('Dashboard refreshed.');
  });

  // ---------------------------------------------------------------------------
  // Tab Switching
  // ---------------------------------------------------------------------------
  const tabBtns = [...document.querySelectorAll('.adm-tabs [role="tab"]')];
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabBtns.forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      document.querySelectorAll('[role="tabpanel"]').forEach(p => {
        p.hidden = p.id !== `panel-${target}`;
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Load Dashboard Snapshot
  // ---------------------------------------------------------------------------
  async function loadDashboard() {
    const snap = await api('dashboard');
    state.tickets = snap.tickets || [];
    state.brands = snap.brands || [];
    state.siteData = snap.siteData || null;
    state.health = snap.health || {};
    state.dbSource = snap.dbSource || '—';

    const dbPill = $('#adm-db-pill');
    dbPill.textContent = `DB: ${state.dbSource}`;
    dbPill.className = 'adm-pill is-ok';

    const allowEdits = Boolean(state.health.allowFileEdits);
    ['btn-save-brands', 'btn-add-brand', 'btn-save-services', 'btn-save-portfolio', 'btn-save-contact', 'btn-save-faqs', 'btn-add-faq'].forEach(id => {
      const b = document.getElementById(id);
      if (b) {
        b.disabled = !allowEdits;
        if (!allowEdits) b.title = 'Available when running locally with node server.mjs';
      }
    });

    renderKpis();
    renderTickets();
    renderBrands();
    renderServicesEditor();
    renderPortfolioEditor();
    renderFaqsAndContact();
    renderHealth();
  }

  function renderKpis() {
    const t = state.tickets;
    const pending = t.filter(x => x.status === 'confirmed' || x.status === 'reviewing').length;
    const sent = t.filter(x => x.status === 'audit_sent' || x.status === 'converted').length;
    $('#kpi-total').textContent = String(t.length);
    $('#kpi-total-sub').textContent = `${sent} audited / converted`;
    $('#kpi-pending').textContent = String(pending);

    const feat = state.brands.filter(b => b.featured).length;
    $('#kpi-brands').textContent = state.brands.length ? String(state.brands.length) : '—';
    $('#kpi-brands-sub').textContent = state.brands.length ? `${feat} featured in manifest` : 'Read-only runtime';

    if (state.siteData) {
      const fq = state.siteData.faqs?.length || 0;
      const sites = state.siteData.portfolio?.sites?.length || 0;
      const films = state.siteData.portfolio?.films?.length || 0;
      $('#kpi-content').textContent = `${fq + sites + films}`;
      $('#kpi-content-sub').textContent = `${fq} FAQs • ${sites} Sites • ${films} Films`;
    } else {
      $('#kpi-content').textContent = 'Live';
      $('#kpi-content-sub').textContent = 'Static build';
    }
  }

  // ---------------------------------------------------------------------------
  // Tab 1: Tickets CRM
  // ---------------------------------------------------------------------------
  function getFilteredTickets() {
    const q = $('#ticket-search').value.trim().toLowerCase();
    const st = $('#ticket-status-filter').value;
    const sp = $('#ticket-spend-filter').value;
    return state.tickets.filter(t => {
      if (st !== 'all' && t.status !== st) return false;
      if (sp !== 'all' && t.adSpend !== sp) return false;
      if (!q) return true;
      return [t.bookingId, t.passengerName, t.brandName, t.email, t.contactNumber, t.boardingLocation]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }

  function statusLabel(st) {
    return ({ confirmed: 'Confirmed', reviewing: 'Reviewing', audit_sent: 'Audit Sent', converted: 'Converted', archived: 'Archived' })[st] || st;
  }

  function renderTickets() {
    const tbody = $('#tickets-tbody');
    const rows = getFilteredTickets();
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:28px;color:#5a5146">No matching boarding pass tickets found.</td></tr>';
      return;
    }

    tbody.innerHTML = rows
      .map(t => {
        const turb = (t.turbulence || []).slice(0, 2).map(x => `<span class="adm-chip">${esc(x)}</span>`).join(' ');
        const extra = (t.turbulence?.length || 0) > 2 ? `<span class="adm-muted">+${t.turbulence.length - 2}</span>` : '';
        return `
          <tr data-booking="${esc(t.bookingId)}">
            <td><span class="adm-mono">${esc(t.bookingId)}</span><div class="adm-muted">${esc(t.verifyRef)}</div></td>
            <td><strong>${esc(t.brandName)}</strong><div class="adm-muted">${esc(t.passengerName)} • ${esc(t.boardingLocation)}</div></td>
            <td><div>${esc(t.contactNumber)}</div><div class="adm-muted">${esc(t.email)}</div></td>
            <td><div><strong>${esc(t.adSpend)}</strong></div><div class="adm-tag-chips">${turb} ${extra}</div></td>
            <td><span class="adm-badge st-${esc(t.status)}">${esc(statusLabel(t.status))}</span></td>
            <td><div>${esc(t.issuedOn)}</div><div class="adm-muted">${esc(t.leadSource)}</div></td>
            <td><button type="button" class="adm-btn sm primary" data-open-ticket="${esc(t.bookingId)}">Manage ↗</button></td>
          </tr>
        `;
      })
      .join('');
  }

  $('#ticket-search').addEventListener('input', renderTickets);
  $('#ticket-status-filter').addEventListener('change', renderTickets);
  $('#ticket-spend-filter').addEventListener('change', renderTickets);

  $('#tickets-tbody').addEventListener('click', e => {
    const btn = e.target.closest('[data-open-ticket]');
    const tr = btn || e.target.closest('tr[data-booking]');
    if (!tr) return;
    const id = btn ? btn.dataset.openTicket : tr.dataset.booking;
    if (id) openTicketDrawer(id);
  });

  function openTicketDrawer(bookingId) {
    const t = state.tickets.find(x => x.bookingId === bookingId);
    if (!t) return;
    state.activeBookingId = bookingId;

    $('#drawer-booking-id').textContent = `${t.bookingId} · REF ${t.verifyRef}`;
    $('#drawer-title').textContent = t.brandName;

    const waClean = String(t.contactNumber || '').replace(/\D/g, '');
    const waNum = waClean.length === 10 ? `91${waClean}` : waClean;
    const waMsg = `Hi ${t.firstName || t.passengerName}! Crew update from D2CPilot regarding your D2C Airlines brand audit (${t.bookingId}) for ${t.brandName}:`;

    const locHref = /^https?:\/\//i.test(t.boardingLocation)
      ? t.boardingLocation
      : (t.boardingLocation.startsWith('@')
        ? `https://instagram.com/${t.boardingLocation.slice(1)}`
        : `https://${t.boardingLocation}`);

    $('#drawer-details').innerHTML = `
      <div class="adm-detail-item"><small>Passenger</small><strong>${esc(t.passengerName)}</strong></div>
      <div class="adm-detail-item"><small>Brand Website / IG</small><a href="${esc(locHref)}" target="_blank" rel="noopener noreferrer">${esc(t.boardingLocation)} ↗</a></div>
      <div class="adm-detail-item"><small>WhatsApp / Phone</small><strong>${esc(t.contactNumber)}</strong></div>
      <div class="adm-detail-item"><small>Email</small><strong>${esc(t.email)}</strong></div>
      <div class="adm-detail-item"><small>Monthly Ad Spend</small><strong>${esc(t.adSpend)}</strong></div>
      <div class="adm-detail-item"><small>Issued / Source</small><strong>${esc(t.issuedOn)} · ${esc(t.leadSource)}</strong></div>
    `;

    $('#drawer-turbulence').innerHTML = (t.turbulence?.length ? t.turbulence : ['None specified'])
      .map(tag => `<span class="adm-chip">${esc(tag)}</span>`)
      .join('');

    $('#drawer-status').value = t.status || 'confirmed';
    $('#drawer-notes').value = t.notes || '';
    $('#drawer-wa').href = `https://wa.me/${waNum}?text=${encodeURIComponent(waMsg)}`;
    $('#drawer-mail').href = `mailto:${encodeURIComponent(t.email)}?subject=${encodeURIComponent(`D2C Airlines Audit (${t.bookingId}) · ${t.brandName}`)}`;
    $('#ticket-drawer-backdrop').hidden = false;
  }

  function closeTicketDrawer() {
    $('#ticket-drawer-backdrop').hidden = true;
    state.activeBookingId = null;
  }

  $('#drawer-close').addEventListener('click', closeTicketDrawer);
  $('#ticket-drawer-backdrop').addEventListener('click', e => {
    if (e.target.id === 'ticket-drawer-backdrop') closeTicketDrawer();
  });

  $('#drawer-save').addEventListener('click', async () => {
    if (!state.activeBookingId) return;
    const status = $('#drawer-status').value;
    const notes = $('#drawer-notes').value;
    try {
      await api('ticket-update', { method: 'PATCH', body: { bookingId: state.activeBookingId, status, notes } });
      const idx = state.tickets.findIndex(x => x.bookingId === state.activeBookingId);
      if (idx !== -1) {
        state.tickets[idx].status = status;
        state.tickets[idx].notes = notes;
      }
      renderKpis();
      renderTickets();
      showToast(`Ticket ${state.activeBookingId} updated.`);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  $('#drawer-delete').addEventListener('click', async () => {
    if (!state.activeBookingId) return;
    if (!confirm(`Delete boarding pass ${state.activeBookingId}? This cannot be undone.`)) return;
    try {
      await api('ticket-delete', { method: 'DELETE', body: { bookingId: state.activeBookingId } });
      state.tickets = state.tickets.filter(x => x.bookingId !== state.activeBookingId);
      closeTicketDrawer();
      renderKpis();
      renderTickets();
      showToast('Ticket deleted.');
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  // Manual ticket modal
  const newTicketDlg = $('#modal-new-ticket');
  $('#btn-new-ticket').addEventListener('click', () => {
    $('#nt-error').hidden = true;
    $('#form-new-ticket').reset();
    newTicketDlg.showModal();
  });
  $('#modal-ticket-cancel').addEventListener('click', () => newTicketDlg.close());
  $('#form-new-ticket').addEventListener('submit', async e => {
    e.preventDefault();
    $('#nt-error').hidden = true;
    try {
      const payload = {
        passengerName: $('#nt-name').value,
        brandName: $('#nt-brand').value,
        boardingLocation: $('#nt-loc').value,
        contactNumber: $('#nt-phone').value,
        email: $('#nt-email').value,
        adSpend: $('#nt-spend').value,
        notes: $('#nt-notes').value
      };
      const res = await api('ticket-create', { method: 'POST', body: payload });
      newTicketDlg.close();
      await loadDashboard();
      showToast(`Issued manual pass ${res.bookingId}.`);
    } catch (err) {
      $('#nt-error').textContent = err.message;
      $('#nt-error').hidden = false;
    }
  });

  // Safe CSV Export (neutralizes spreadsheet formula injection)
  function csvCell(val) {
    let str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
    return `"${str.replace(/"/g, '""')}"`;
  }

  $('#btn-export-csv').addEventListener('click', () => {
    const rows = getFilteredTickets();
    const cols = ['Booking ID', 'Status', 'Passenger', 'Brand', 'Website/IG', 'Phone', 'Email', 'Ad Spend', 'Turbulence', 'Notes', 'Issued On', 'Created At'];
    const lines = [cols.map(csvCell).join(',')];
    for (const t of rows) {
      lines.push([
        t.bookingId, t.status, t.passengerName, t.brandName, t.boardingLocation,
        t.contactNumber, t.email, t.adSpend, (t.turbulence || []).join('; '),
        t.notes || '', t.issuedOn, t.createdAt
      ].map(csvCell).join(','));
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `d2cpilot-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // ---------------------------------------------------------------------------
  // Tab 2: Brand Roster Manager
  // ---------------------------------------------------------------------------
  function renderBrands() {
    const host = $('#brands-list');
    if (!state.brands.length) {
      host.innerHTML = '<p class="adm-muted">Brand manifest editing is available when running on Node server.mjs locally.</p>';
      return;
    }
    const q = $('#brand-search').value.trim().toLowerCase();
    const featOnly = $('#brand-featured-only').checked;

    const list = state.brands.filter(b => {
      if (featOnly && !b.featured) return false;
      if (!q) return true;
      return (b.name + ' ' + b.id).toLowerCase().includes(q);
    });

    host.innerHTML = list
      .map(b => `
        <div class="adm-brand-row" data-brand-id="${esc(b.id)}">
          <img src="${esc(b.logo)}" alt="" loading="lazy">
          <input type="text" class="br-name" value="${esc(b.name)}" aria-label="Brand name">
          <input type="text" class="br-logo" value="${esc(b.logo)}" aria-label="Logo path">
          <input type="number" class="br-order" value="${Number(b.order) || 1}" min="1" aria-label="Display order">
          <label class="adm-toggle"><input type="checkbox" class="br-feat" ${b.featured ? 'checked' : ''}> Featured</label>
          <button type="button" class="adm-btn sm danger br-del" aria-label="Delete brand">Remove</button>
        </div>
      `)
      .join('');
  }

  $('#brand-search').addEventListener('input', renderBrands);
  $('#brand-featured-only').addEventListener('change', renderBrands);

  $('#brands-list').addEventListener('change', e => {
    const row = e.target.closest('.adm-brand-row');
    if (!row) return;
    const item = state.brands.find(b => b.id === row.dataset.brandId);
    if (!item) return;
    item.name = row.querySelector('.br-name').value;
    item.logo = row.querySelector('.br-logo').value;
    item.order = Number(row.querySelector('.br-order').value) || item.order;
    item.featured = row.querySelector('.br-feat').checked;
  });

  $('#brands-list').addEventListener('click', e => {
    const del = e.target.closest('.br-del');
    if (!del) return;
    const row = del.closest('.adm-brand-row');
    state.brands = state.brands.filter(b => b.id !== row.dataset.brandId);
    renderBrands();
    renderKpis();
  });

  $('#btn-add-brand').addEventListener('click', () => {
    const nextOrder = state.brands.reduce((m, b) => Math.max(m, Number(b.order) || 0), 0) + 1;
    const slug = `brand-${Date.now().toString(36)}`;
    state.brands.unshift({
      id: slug,
      name: 'New D2C Brand',
      logo: 'assets/plane.svg',
      width: 300,
      height: 100,
      featured: false,
      order: nextOrder
    });
    renderBrands();
    renderKpis();
    showToast('Added brand row — edit details and click Save Brands Manifest.');
  });

  $('#btn-save-brands').addEventListener('click', async () => {
    try {
      const res = await api('brands-save', { method: 'POST', body: { brands: state.brands } });
      state.brands = res.brands;
      renderBrands();
      renderKpis();
      showToast(`Saved ${state.brands.length} brands to brands-data.js.`);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  // ---------------------------------------------------------------------------
  // Tab 3: Services Strip & WE FLY D2C BRANDS Intro
  // ---------------------------------------------------------------------------
  function renderServicesEditor() {
    if (!state.siteData) return;
    const nav = state.siteData.servicesNav || [];
    $('#services-nav-grid').innerHTML = nav
      .map((s, idx) => `
        <div class="adm-row-card" data-svc-idx="${idx}">
          <div class="adm-mono" style="color:var(--red)">SLOT ${esc(s.num)} · ${esc(s.href)}</div>
          <label class="adm-field">Service Heading <input type="text" class="sv-title" value="${esc(s.title)}"></label>
          <label class="adm-field">Platform Subtitle <input type="text" class="sv-sub" value="${esc(s.subtitle)}"></label>
        </div>
      `)
      .join('');
    $('#intro-lead-copy').value = state.siteData.deckIntro?.leadCopy || '';
    $('#intro-sarcasm-copy').value = state.siteData.deckIntro?.sarcasmText || '';
  }

  $('#btn-save-services').addEventListener('click', async () => {
    const nav = [...document.querySelectorAll('#services-nav-grid [data-svc-idx]')].map((el, idx) => ({
      href: state.siteData.servicesNav[idx]?.href || '#ads',
      title: el.querySelector('.sv-title').value,
      subtitle: el.querySelector('.sv-sub').value
    }));
    const deckIntro = {
      leadCopy: $('#intro-lead-copy').value,
      sarcasmText: $('#intro-sarcasm-copy').value
    };
    try {
      await api('services-save', { method: 'POST', body: { servicesNav: nav, deckIntro } });
      state.siteData.servicesNav = nav.map((n, i) => ({ ...n, num: String(i + 1).padStart(2, '0') }));
      state.siteData.deckIntro = deckIntro;
      showToast('Updated Services Bar & Intro in index.html.');
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  // ---------------------------------------------------------------------------
  // Tab 4: Portfolio (Our Work)
  // ---------------------------------------------------------------------------
  function renderPortfolioEditor() {
    if (!state.siteData?.portfolio) return;
    const { sites = [], films = [] } = state.siteData.portfolio;

    $('#portfolio-sites-grid').innerHTML = sites
      .map((s, idx) => `
        <div class="adm-row-card" data-site-idx="${idx}">
          <div class="adm-mono" style="color:var(--red)">STOREFRONT 0${idx + 1}</div>
          <label class="adm-field">Brand Name <input type="text" class="ps-name" value="${esc(s.name)}"></label>
          <div class="adm-grid-2">
            <label class="adm-field">Category <input type="text" class="ps-cat" value="${esc(s.category)}"></label>
            <label class="adm-field">Domain <input type="text" class="ps-dom" value="${esc(s.domain)}"></label>
          </div>
          <label class="adm-field">Summary <textarea class="ps-desc" style="min-height:66px">${esc(s.description)}</textarea></label>
        </div>
      `)
      .join('');

    $('#portfolio-films-grid').innerHTML = films
      .map((f, idx) => `
        <div class="adm-row-card" data-film-idx="${idx}" data-film-id="${Number(f.id)}">
          <div class="adm-mono">REEL #${idx + 1} · ${Number(f.durationSec)}s MP4</div>
          <div class="adm-grid-2">
            <label class="adm-field">Film Title <input type="text" class="pf-title" value="${esc(f.title)}"></label>
            <label class="adm-field">Client / Vertical <input type="text" class="pf-client" value="${esc(f.client)}"></label>
          </div>
        </div>
      `)
      .join('');
  }

  $('#btn-save-portfolio').addEventListener('click', async () => {
    const sites = [...document.querySelectorAll('#portfolio-sites-grid [data-site-idx]')].map(el => ({
      name: el.querySelector('.ps-name').value,
      category: el.querySelector('.ps-cat').value,
      domain: el.querySelector('.ps-dom').value,
      description: el.querySelector('.ps-desc').value
    }));
    const films = [...document.querySelectorAll('#portfolio-films-grid [data-film-idx]')].map(el => ({
      id: Number(el.dataset.filmId),
      title: el.querySelector('.pf-title').value,
      client: el.querySelector('.pf-client').value
    }));
    try {
      await api('portfolio-save', { method: 'POST', body: { sites, films } });
      showToast('Updated Our Work storefronts & film reel in work.js.');
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  // ---------------------------------------------------------------------------
  // Tab 5: FAQs & Global Contact Info
  // ---------------------------------------------------------------------------
  function renderFaqsAndContact() {
    if (!state.siteData) return;
    const c = state.siteData.contact || {};
    $('#cfg-phone').value = c.phone || '';
    $('#cfg-email').value = c.email || '';
    $('#cfg-gate').value = c.gateBadge || '';
    $('#cfg-address').value = c.address || '';

    const list = $('#faqs-list');
    list.innerHTML = (state.siteData.faqs || [])
      .map((f, idx) => `
        <div class="adm-row-card" data-faq-idx="${idx}">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="adm-mono">FAQ 0${idx + 1}</span>
            <button type="button" class="adm-btn sm danger faq-del">Remove</button>
          </div>
          <label class="adm-field">Question <input type="text" class="fq-q" value="${esc(f.question)}"></label>
          <label class="adm-field">Answer <textarea class="fq-a" style="min-height:66px">${esc(f.answer)}</textarea></label>
        </div>
      `)
      .join('');
  }

  function syncLocalFaqDraft() {
    state.siteData.faqs = [...document.querySelectorAll('#faqs-list [data-faq-idx]')].map(el => ({
      question: el.querySelector('.fq-q').value,
      answer: el.querySelector('.fq-a').value
    }));
  }

  $('#faqs-list').addEventListener('click', e => {
    const del = e.target.closest('.faq-del');
    if (!del) return;
    syncLocalFaqDraft();
    const idx = Number(del.closest('[data-faq-idx]').dataset.faqIdx);
    state.siteData.faqs.splice(idx, 1);
    renderFaqsAndContact();
  });

  $('#btn-add-faq').addEventListener('click', () => {
    syncLocalFaqDraft();
    state.siteData.faqs.push({ question: 'New question?', answer: 'Answer goes here.' });
    renderFaqsAndContact();
  });

  $('#btn-save-faqs').addEventListener('click', async () => {
    syncLocalFaqDraft();
    try {
      const res = await api('faqs-save', { method: 'POST', body: { faqs: state.siteData.faqs } });
      state.siteData.faqs = res.faqs;
      renderFaqsAndContact();
      renderKpis();
      showToast(`Saved ${res.faqs.length} FAQs to index.html.`);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  $('#btn-save-contact').addEventListener('click', async () => {
    try {
      const payload = {
        phone: $('#cfg-phone').value,
        email: $('#cfg-email').value,
        gateBadge: $('#cfg-gate').value,
        address: $('#cfg-address').value
      };
      const res = await api('contact-save', { method: 'POST', body: payload });
      state.siteData.contact = res.contact;
      showToast('Global contact phone, email, and address updated across pages.');
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  // ---------------------------------------------------------------------------
  // Tab 6: System Diagnostics & Backup
  // ---------------------------------------------------------------------------
  function renderHealth() {
    const h = state.health || {};
    const items = [
      ['Database Engine', h.databaseMode || 'unknown', true],
      ['Supabase REST', h.supabaseConfigured ? 'Connected' : 'Local SQLite Fallback', h.supabaseConfigured],
      ['Google Sheets Sync', h.googleSheetsConfigured ? 'Configured' : 'Credentials Pending', h.googleSheetsConfigured],
      ['Email Delivery (Resend)', h.emailConfigured ? 'Configured' : 'API Key Pending', h.emailConfigured],
      ['Notification Email', h.agencyNotificationEmail || 'hello@d2cpilot.com', true],
      ['Admin Password', h.adminPasswordConfigured ? 'Configured in Env' : 'Local 127.0.0.1 Dev Mode', h.adminPasswordConfigured],
      ['SQLite File Size', `${Math.round((h.localSqliteSizeBytes || 0) / 1024)} KB`, true],
      ['Site File Editing', h.allowFileEdits ? 'Enabled (Node Local)' : 'Read-Only Serverless', h.allowFileEdits]
    ];
    $('#health-grid').innerHTML = items
      .map(([k, v, ok]) => `
        <div class="adm-health-item">
          <div><div class="adm-mono" style="font-size:11px;color:var(--muted)">${esc(k)}</div><strong>${esc(v)}</strong></div>
          <span class="adm-pill ${ok ? 'is-ok' : 'is-warn'}">${ok ? 'OK' : 'WARN'}</span>
        </div>
      `)
      .join('');
  }

  $('#btn-download-backup').addEventListener('click', () => {
    const dump = {
      exportedAt: new Date().toISOString(),
      tickets: state.tickets,
      brands: state.brands,
      siteData: state.siteData
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `d2cpilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#ticket-drawer-backdrop').hidden) closeTicketDrawer();
  });

  checkSession();
})();
