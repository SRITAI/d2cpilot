import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSupabaseHeaders, loadLocalEnv } from './lead-handler.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PRIVATE_DIR = path.join(ROOT_DIR, 'private');
const SQLITE_PATH = path.join(PRIVATE_DIR, 'boarding-passes.db');

const COOKIE_NAME = 'd2c_admin_session';
const SESSION_TTL_SEC = 12 * 60 * 60;
const TICKET_STATUSES = new Set(['confirmed', 'reviewing', 'audit_sent', 'converted', 'archived']);

// Ephemeral fallback signing key per local process when env secret is unset
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

const escapeHtml = s =>
  String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const unescapeHtml = s =>
  String(s ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

function isLoopbackIp(ip) {
  const clean = String(ip || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1' || clean === 'localhost';
}

function getSigningSecret() {
  return String(process.env.ADMIN_TOKEN_SECRET || process.env.ADMIN_PASSWORD || process.env.BOARDING_PASS_SECRET || EPHEMERAL_SECRET);
}

function signToken(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.', 2);
  if (!payloadB64 || !sigB64) return null;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function buildCookieHeader(value, maxAgeSec, secure = false) {
  const flags = [`${COOKIE_NAME}=${encodeURIComponent(value)}`, 'Path=/', `Max-Age=${maxAgeSec}`, 'HttpOnly', 'SameSite=Strict'];
  if (secure) flags.push('Secure');
  return flags.join('; ');
}

function getAuthenticatedSession(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  return verifyToken(cookies[COOKIE_NAME]);
}

// ---------------------------------------------------------------------------
// Database Helpers (Local SQLite + Optional Supabase REST)
// ---------------------------------------------------------------------------
let sqliteModulePromise = null;
async function openLocalDb() {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  if (!sqliteModulePromise) sqliteModulePromise = import('node:sqlite');
  const { DatabaseSync } = await sqliteModulePromise;
  const db = new DatabaseSync(SQLITE_PATH);
  db.exec(`
    CREATE TABLE IF NOT EXISTS boarding_passes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id TEXT NOT NULL UNIQUE,
      verify_ref TEXT NOT NULL UNIQUE,
      passenger_name TEXT NOT NULL,
      first_name TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      boarding_location TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      phone_norm TEXT NOT NULL,
      email TEXT NOT NULL,
      email_norm TEXT NOT NULL,
      brand_norm TEXT NOT NULL,
      ad_spend TEXT NOT NULL,
      turbulence_json TEXT NOT NULL,
      lead_source TEXT NOT NULL,
      consent INTEGER NOT NULL CHECK (consent = 1),
      client_ip_hash TEXT,
      issued_on TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ticket_meta (
      booking_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'confirmed',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
  return db;
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key, headers: buildSupabaseHeaders(key) };
}

async function listTicketsFromDb({ allowLocalSqlite }) {
  const supa = supabaseConfig();
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/boarding_passes?select=*&order=created_at.desc&limit=500`, {
      headers: supa.headers
    });
    if (!res.ok) throw new Error(`Supabase fetch failed (${res.status})`);
    const rows = await res.json();
    // Merge optional local meta cache if available
    const metaMap = new Map();
    if (allowLocalSqlite && fs.existsSync(SQLITE_PATH)) {
      const db = await openLocalDb();
      try {
        for (const m of db.prepare('SELECT booking_id, status, notes, updated_at FROM ticket_meta').all()) {
          metaMap.set(m.booking_id, m);
        }
      } finally {
        db.close();
      }
    }
    return {
      source: 'supabase',
      tickets: rows.map(r => {
        const meta = metaMap.get(r.booking_id);
        return {
          bookingId: r.booking_id,
          verifyRef: r.verify_ref,
          passengerName: r.passenger_name,
          firstName: r.first_name,
          brandName: r.brand_name,
          boardingLocation: r.boarding_location,
          contactNumber: r.contact_number,
          email: r.email,
          adSpend: r.ad_spend || 'Not specified',
          turbulence: Array.isArray(r.turbulence) ? r.turbulence : [],
          leadSource: r.lead_source || 'website',
          googleSheetsSynced: Boolean(r.google_sheets_synced),
          agencyEmailSent: Boolean(r.agency_email_sent),
          customerEmailSent: Boolean(r.customer_email_sent),
          issuedOn: r.issued_on,
          createdAt: r.created_at,
          status: r.audit_status || meta?.status || 'confirmed',
          notes: r.admin_notes || meta?.notes || '',
          updatedAt: meta?.updated_at || r.created_at
        };
      })
    };
  }

  if (!allowLocalSqlite) {
    throw new Error('No database configured for remote runtime (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY required).');
  }

  const db = await openLocalDb();
  try {
    const rows = db
      .prepare(`
        SELECT b.*, COALESCE(m.status, 'confirmed') AS status, COALESCE(m.notes, '') AS notes, m.updated_at AS meta_updated_at
        FROM boarding_passes b
        LEFT JOIN ticket_meta m ON m.booking_id = b.booking_id
        ORDER BY b.created_at DESC
      `)
      .all();

    return {
      source: 'local_sqlite',
      tickets: rows.map(r => {
        let turb = [];
        try { turb = JSON.parse(r.turbulence_json || '[]'); } catch {}
        return {
          bookingId: r.booking_id,
          verifyRef: r.verify_ref,
          passengerName: r.passenger_name,
          firstName: r.first_name,
          brandName: r.brand_name,
          boardingLocation: r.boarding_location,
          contactNumber: r.contact_number,
          email: r.email,
          adSpend: r.ad_spend || 'Not specified',
          turbulence: Array.isArray(turb) ? turb : [],
          leadSource: r.lead_source || 'website',
          googleSheetsSynced: false,
          agencyEmailSent: false,
          customerEmailSent: false,
          issuedOn: r.issued_on,
          createdAt: r.created_at,
          status: TICKET_STATUSES.has(r.status) ? r.status : 'confirmed',
          notes: r.notes || '',
          updatedAt: r.meta_updated_at || r.created_at
        };
      })
    };
  } finally {
    db.close();
  }
}

async function updateTicketInDb(body, { allowLocalSqlite }) {
  const bookingId = String(body?.bookingId || '').trim();
  const status = String(body?.status || '').trim();
  const notes = String(body?.notes ?? '').trim().slice(0, 1500);
  if (!bookingId || !/^D2C-[A-Z0-9-]+$/i.test(bookingId)) {
    return { status: 400, payload: { ok: false, error: 'Valid bookingId is required.' } };
  }
  if (status && !TICKET_STATUSES.has(status)) {
    return { status: 400, payload: { ok: false, error: 'Invalid ticket status.' } };
  }

  const nowIso = new Date().toISOString();
  const supa = supabaseConfig();
  if (supa) {
    const patchBody = { updated_at: nowIso };
    if (status) patchBody.audit_status = status;
    if (body?.notes !== undefined) patchBody.admin_notes = notes;

    const patchRes = await fetch(
      `${supa.url}/rest/v1/boarding_passes?booking_id=eq.${encodeURIComponent(bookingId)}`,
      {
        method: 'PATCH',
        headers: {
          ...supa.headers,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(patchBody)
      }
    );
    if (!patchRes.ok) {
      return { status: 502, payload: { ok: false, error: `Supabase update failed (${patchRes.status})` } };
    }
    const updatedRows = await patchRes.json();
    if (!Array.isArray(updatedRows) || !updatedRows.length) {
      return { status: 404, payload: { ok: false, error: 'Ticket not found.' } };
    }

    if (allowLocalSqlite && fs.existsSync(SQLITE_PATH)) {
      const db = await openLocalDb();
      try {
        db.prepare(`
          INSERT INTO ticket_meta (booking_id, status, notes, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(booking_id) DO UPDATE SET status=excluded.status, notes=excluded.notes, updated_at=excluded.updated_at
        `).run(bookingId, updatedRows[0].audit_status || status || 'confirmed', updatedRows[0].admin_notes ?? notes, updatedRows[0].updated_at || nowIso);
      } finally {
        db.close();
      }
    }

    return {
      status: 200,
      payload: {
        ok: true,
        bookingId,
        status: updatedRows[0].audit_status || 'confirmed',
        notes: updatedRows[0].admin_notes || '',
        updatedAt: updatedRows[0].updated_at || nowIso
      }
    };
  }

  if (!allowLocalSqlite) {
    return { status: 503, payload: { ok: false, error: 'Database credentials missing.' } };
  }

  const db = await openLocalDb();
  try {
    const exists = db.prepare('SELECT booking_id FROM boarding_passes WHERE booking_id = ?').get(bookingId);
    if (!exists) return { status: 404, payload: { ok: false, error: 'Ticket not found.' } };
    const cur = db.prepare('SELECT status, notes FROM ticket_meta WHERE booking_id = ?').get(bookingId);
    const nextStatus = status || cur?.status || 'confirmed';
    const nextNotes = body?.notes !== undefined ? notes : (cur?.notes || '');
    db.prepare(`
      INSERT INTO ticket_meta (booking_id, status, notes, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(booking_id) DO UPDATE SET status=excluded.status, notes=excluded.notes, updated_at=excluded.updated_at
    `).run(bookingId, nextStatus, nextNotes, nowIso);
    return { status: 200, payload: { ok: true, bookingId, status: nextStatus, notes: nextNotes, updatedAt: nowIso } };
  } finally {
    db.close();
  }
}

async function createTicketInDb(body, { allowLocalSqlite }) {
  const passengerName = String(body?.passengerName || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const brandName = String(body?.brandName || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const boardingLocation = String(body?.boardingLocation || '').trim().slice(0, 160);
  const contactNumber = String(body?.contactNumber || '').trim().slice(0, 24);
  const email = String(body?.email || '').trim().slice(0, 120);
  const adSpend = String(body?.adSpend || 'Not specified').trim();
  const status = TICKET_STATUSES.has(body?.status) ? body.status : 'confirmed';
  const notes = String(body?.notes || '').trim().slice(0, 1500);
  const turbulence = Array.isArray(body?.turbulence) ? body.turbulence.map(String).slice(0, 8) : [];

  if (passengerName.length < 2 || brandName.length < 2 || !boardingLocation || !contactNumber || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { status: 400, payload: { ok: false, error: 'Please complete passenger, brand, website/IG, phone, and valid email.' } };
  }

  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const bookingId = `D2C-${yy}${mm}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const brandNorm = brandName.toLowerCase().replace(/\s+/g, ' ');
  const emailNorm = email.toLowerCase();
  const phoneNorm = contactNumber.replace(/\D/g, '');
  const secret = process.env.BOARDING_PASS_SECRET || 'd2c-airlines-dev-secret';
  const verifyRef = crypto.createHmac('sha256', secret).update(`${bookingId}:${brandNorm}`).digest('hex').slice(0, 12).toUpperCase();
  const firstName = passengerName.split(/\s+/)[0] || passengerName;
  const issuedOn = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(now);
  const createdAt = now.toISOString();

  const supa = supabaseConfig();
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/boarding_passes`, {
      method: 'POST',
      headers: { ...supa.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        booking_id: bookingId,
        verify_ref: verifyRef,
        passenger_name: passengerName,
        first_name: firstName,
        brand_name: brandName,
        boarding_location: boardingLocation,
        contact_number: contactNumber,
        email,
        ad_spend: adSpend,
        turbulence,
        lead_source: 'admin_manual_entry',
        consent: true,
        client_ip_hash: 'admin',
        issued_on: issuedOn,
        audit_status: status,
        admin_notes: notes,
        updated_at: createdAt
      })
    });
    if (!res.ok) return { status: 502, payload: { ok: false, error: `Supabase insert failed (${res.status})` } };
    return { status: 201, payload: { ok: true, bookingId } };
  }

  if (!allowLocalSqlite) return { status: 503, payload: { ok: false, error: 'Database credentials missing.' } };
  const db = await openLocalDb();
  try {
    db.prepare(`
      INSERT INTO boarding_passes (
        booking_id, verify_ref, passenger_name, first_name, brand_name, boarding_location,
        contact_number, phone_norm, email, email_norm, brand_norm, ad_spend,
        turbulence_json, lead_source, consent, client_ip_hash, issued_on, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).run(
      bookingId, verifyRef, passengerName, firstName, brandName, boardingLocation,
      contactNumber, phoneNorm, email, emailNorm, brandNorm, adSpend,
      JSON.stringify(turbulence), 'admin_manual_entry', 'admin', issuedOn, createdAt
    );
    db.prepare('INSERT OR REPLACE INTO ticket_meta (booking_id, status, notes, updated_at) VALUES (?, ?, ?, ?)').run(bookingId, status, notes, createdAt);
    return { status: 201, payload: { ok: true, bookingId } };
  } finally {
    db.close();
  }
}

async function deleteTicketInDb(bookingId, { allowLocalSqlite }) {
  if (!bookingId) return { status: 400, payload: { ok: false, error: 'bookingId is required.' } };
  const supa = supabaseConfig();
  if (supa) {
    const res = await fetch(`${supa.url}/rest/v1/boarding_passes?booking_id=eq.${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      headers: supa.headers
    });
    if (!res.ok) return { status: 502, payload: { ok: false, error: `Supabase delete failed (${res.status})` } };
    return { status: 200, payload: { ok: true, deleted: bookingId } };
  }
  if (!allowLocalSqlite) return { status: 503, payload: { ok: false, error: 'Database credentials missing.' } };
  const db = await openLocalDb();
  try {
    db.prepare('DELETE FROM ticket_meta WHERE booking_id = ?').run(bookingId);
    const info = db.prepare('DELETE FROM boarding_passes WHERE booking_id = ?').run(bookingId);
    if (!info.changes) return { status: 404, payload: { ok: false, error: 'Ticket not found.' } };
    return { status: 200, payload: { ok: true, deleted: bookingId } };
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Website Content Readers & Writers (Local Filesystem)
// ---------------------------------------------------------------------------
function readBrandsList() {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'brands-data.js'), 'utf8');
  const eq = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (eq === -1 || end === -1) throw new Error('Could not parse brands-data.js');
  return JSON.parse(raw.slice(eq, end + 1));
}

function writeBrandsList(brands) {
  const clean = brands.map((b, idx) => ({
    id: String(b.id || `brand-${idx + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, ''),
    name: String(b.name || '').trim(),
    logo: String(b.logo || 'assets/plane.svg').trim(),
    width: Math.max(20, Math.min(2000, Number(b.width) || 400)),
    height: Math.max(20, Math.min(2000, Number(b.height) || 120)),
    featured: Boolean(b.featured),
    order: Number(b.order) || idx + 1
  })).filter(b => b.name && b.id);

  clean.sort((a, b) => a.order - b.order);
  const out = `// Add clients here in display order. The count follows the number of unique IDs.\nwindow.D2CPilotBrands = ${JSON.stringify(clean, null, 2)};\n`;
  fs.writeFileSync(path.join(ROOT_DIR, 'brands-data.js'), out, 'utf8');
  return clean;
}

function readSiteSections() {
  const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');

  // FAQs inside #faq .questions
  const faqBlockMatch = html.match(/<div class="questions">([\s\S]*?)<\/div>\s*<\/section>/i);
  const faqs = [];
  if (faqBlockMatch) {
    const detRe = /<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/gi;
    let m;
    while ((m = detRe.exec(faqBlockMatch[1])) !== null) {
      faqs.push({ question: unescapeHtml(m[1].trim()), answer: unescapeHtml(m[2].trim()) });
    }
  }

  // Footer & contact extraction
  const phone = unescapeHtml((html.match(/class="hub-phone"[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '+91 99925 11325').trim());
  const email = unescapeHtml((html.match(/class="hub-email"[^>]*>([\s\S]*?)<\/a>/i)?.[1] || 'hello@d2cpilot.com').trim());
  const addrRaw = html.match(/#contact[\s\S]*?<address>([\s\S]*?)<\/address>/i)?.[1] || '';
  const address = unescapeHtml(addrRaw.replace(/,\s*<br\s*\/?>\s*/gi, ', ').replace(/<br\s*\/?>\s*/gi, ', ').replace(/,{2,}/g, ',').replace(/\s+/g, ' ').trim());
  const gateBadge = unescapeHtml((html.match(/class="hub-line"><span>[^<]*<\/span><span>([\s\S]*?)<\/span>/i)?.[1] || 'Gurugram • 512').trim());

  // Services nav strip items
  const flightbarMatch = html.match(/<nav id="services"[\s\S]*?<div class="wrap">([\s\S]*?)<\/div><\/nav>/i);
  const servicesNav = [];
  if (flightbarMatch) {
    const itemRe = /<a href="([^"]+)"><span class="fb-top"><small>([^<]+)<\/small><strong>([\s\S]*?)<\/strong><i[^>]*>[^<]*<\/i><\/span><span class="fb-sub">([\s\S]*?)<\/span><\/a>/gi;
    let m;
    while ((m = itemRe.exec(flightbarMatch[1])) !== null) {
      servicesNav.push({
        href: m[1],
        num: m[2].trim(),
        title: unescapeHtml(m[3].trim()),
        subtitle: unescapeHtml(m[4].trim())
      });
    }
  }

  // WE FLY D2C BRANDS intro
  const leadCopy = unescapeHtml((html.match(/class="deck-lead-copy">([\s\S]*?)<\/p>/i)?.[1] || '').trim());
  const sarcasmText = unescapeHtml(
    (html.match(/class="deck-sarcasm">([\s\S]*?)<\/p>/i)?.[1] || '')
      .replace(/<span class="deck-customers">[\s\S]*?<svg[\s\S]*?<\/svg><\/span>/i, 'customers')
      .replace(/<[^>]+>/g, '')
      .trim()
  );

  // Parse Our Work JS data (sites + films arrays)
  const workJs = fs.readFileSync(path.join(ROOT_DIR, 'work.js'), 'utf8');
  let workSites = [];
  const sitesMatch = workJs.match(/const sites=(\[[\s\S]*?\]);/);
  if (sitesMatch) {
    try { workSites = new Function(`return ${sitesMatch[1]}`)(); } catch {}
  }
  let workFilms = [];
  let workLengths = [];
  const filmsMatch = workJs.match(/const films=(\[[\s\S]*?\]);/);
  const lenMatch = workJs.match(/const lengths=(\[[^\]]+\])/);
  if (filmsMatch) {
    try { workFilms = new Function(`return ${filmsMatch[1]}`)(); } catch {}
  }
  if (lenMatch) {
    try { workLengths = new Function(`return ${lenMatch[1]}`)(); } catch {}
  }

  return {
    faqs,
    contact: { phone, email, address, gateBadge },
    servicesNav,
    deckIntro: { leadCopy, sarcasmText },
    portfolio: {
      sites: workSites.map(([name, category, domain, description], idx) => ({ idx, name, category, domain, description })),
      films: workFilms.map(([id, title, client], idx) => ({ idx, id, title, client, durationSec: workLengths[id] ?? 0 }))
    }
  };
}

function saveFaqs(faqs) {
  if (!Array.isArray(faqs) || faqs.length === 0) throw new Error('At least one FAQ is required.');
  const clean = faqs.map(f => ({
    question: String(f.question || '').trim(),
    answer: String(f.answer || '').trim()
  })).filter(f => f.question && f.answer);
  if (!clean.length) throw new Error('FAQs cannot have empty questions or answers.');

  const htmlPath = path.join(ROOT_DIR, 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const rendered = clean
    .map(f => `      <details><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`)
    .join(eol);
  const re = /(<div class="questions">)([\s\S]*?)(<\/div>\s*<\/section>)/i;
  if (!re.test(html)) throw new Error('FAQ container not found in index.html');
  html = html.replace(re, `$1${eol}${rendered}${eol}    $3`);
  fs.writeFileSync(htmlPath, html, 'utf8');
  return clean;
}

function saveServicesAndIntro({ servicesNav, deckIntro }) {
  const htmlPath = path.join(ROOT_DIR, 'index.html');
  let html = fs.readFileSync(htmlPath, 'utf8');

  if (Array.isArray(servicesNav) && servicesNav.length === 4) {
    const eol = html.includes('\r\n') ? '\r\n' : '\n';
    const items = servicesNav.map((s, idx) => {
      const href = /^#[a-z0-9-]+$/i.test(String(s.href || '')) ? s.href : '#ads';
      const num = String(idx + 1).padStart(2, '0');
      const title = escapeHtml(String(s.title || '').trim());
      const sub = escapeHtml(String(s.subtitle || '').trim());
      return `    <a href="${href}"><span class="fb-top"><small>${num}</small><strong>${title}</strong><i aria-hidden="true">↘</i></span><span class="fb-sub">${sub}</span></a>`;
    }).join(eol);
    html = html.replace(/(<nav id="services"[^>]*><div class="wrap">)[\s\S]*?(<\/div><\/nav>)/i, `$1${eol}${items}${eol}  $2`);
  }

  if (deckIntro?.leadCopy) {
    const cleanLead = escapeHtml(String(deckIntro.leadCopy).trim());
    html = html.replace(/(<p class="deck-lead-copy">)[\s\S]*?(<\/p>)/i, `$1${cleanLead}$2`);
  }

  if (deckIntro?.sarcasmText) {
    const raw = String(deckIntro.sarcasmText).trim();
    const esc = escapeHtml(raw);
    const withUnderline = esc.replace(
      /\b(customers)\b/i,
      '<span class="deck-customers">$1<svg class="deck-customers-line" viewBox="0 0 120 14" preserveAspectRatio="none" aria-hidden="true"><path d="M 2 9 Q 38 3, 72 8 T 118 6"/></svg></span>'
    );
    html = html.replace(/(<p class="deck-sarcasm">)[\s\S]*?(<\/p>)/i, `$1${withUnderline}$2`);
  }

  fs.writeFileSync(htmlPath, html, 'utf8');
  return true;
}

function saveContactSettings({ phone, email, address, gateBadge }) {
  const cleanPhone = String(phone || '').trim();
  const phoneDigits = cleanPhone.replace(/\D/g, '').replace(/^0+/, '');
  const waDigits = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const telHref = `+${waDigits}`;
  const cleanEmail = String(email || '').trim();
  const cleanAddr = String(address || '').replace(/,{2,}/g, ',').trim();
  const cleanGate = String(gateBadge || 'Gurugram • 512').trim();

  if (!cleanPhone || waDigits.length < 10) throw new Error('Valid phone number is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) throw new Error('Valid contact email is required.');
  if (cleanAddr.length < 5) throw new Error('Valid street address is required.');

  // Update index.html footer cleanly
  const idxPath = path.join(ROOT_DIR, 'index.html');
  let idxHtml = fs.readFileSync(idxPath, 'utf8');
  const splitPoint = cleanAddr.indexOf('Opp ');
  const addrHtml = splitPoint > 8
    ? `${escapeHtml(cleanAddr.slice(0, splitPoint).trim())}<br>${escapeHtml(cleanAddr.slice(splitPoint).trim())}`
    : escapeHtml(cleanAddr);
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(cleanAddr + ', India')}`;

  idxHtml = idxHtml
    .replace(/(<div class="hub-line"><span>D2C Airlines<\/span><span>)[\s\S]*?(<\/span><\/div>)/i, `$1${escapeHtml(cleanGate)}$2`)
    .replace(/(class="hub-phone" href="tel:)[^"]+(">)[\s\S]*?(<\/a>)/i, `$1${telHref}$2${escapeHtml(cleanPhone)}$3`)
    .replace(/(class="hub-email" href="mailto:)[^"]+(">)[\s\S]*?(<\/a>)/i, `$1${escapeHtml(cleanEmail)}$2${escapeHtml(cleanEmail)}$3`)
    .replace(/(id="footer-brief" href="https:\/\/wa\.me\/)[0-9]+/i, `$1${waDigits}`)
    .replace(/(#contact[\s\S]*?<address>)[\s\S]*?(<\/address>)/i, `$1${addrHtml}$2`)
    .replace(/(class="hub-map" href=")[^"]+(")/i, `$1${mapsUrl}$2`);
  fs.writeFileSync(idxPath, idxHtml, 'utf8');

  // Update secondary HTML files and WhatsApp links consistently
  const syncEmailAndPhone = relFile => {
    const fp = path.join(ROOT_DIR, relFile);
    if (!fs.existsSync(fp)) return;
    let txt = fs.readFileSync(fp, 'utf8');
    txt = txt
      .replace(/mailto:[^"'\s<>]+/gi, `mailto:${cleanEmail}`)
      .replace(/(href="mailto:[^"]+">)[^<]+(<\/a>)/gi, `$1${escapeHtml(cleanEmail)}$2`)
      .replace(/href="tel:\+?[0-9]+"/gi, `href="tel:${telHref}"`)
      .replace(/(href="tel:[^"]+">)[^<]+(<\/a>)/gi, `$1${escapeHtml(cleanPhone)}$2`)
      .replace(/https:\/\/wa\.me\/[0-9]+/gi, `https://wa.me/${waDigits}`);
    fs.writeFileSync(fp, txt, 'utf8');
  };
  ['our-work.html', 'inquiry.html', 'free-ticket.html', 'privacy.html', 'brief.js', 'ticket.js'].forEach(syncEmailAndPhone);

  return { phone: cleanPhone, email: cleanEmail, address: cleanAddr, gateBadge: cleanGate };
}

function savePortfolioData({ sites, films }) {
  const workPath = path.join(ROOT_DIR, 'work.js');
  let js = fs.readFileSync(workPath, 'utf8');

  if (Array.isArray(sites) && sites.length === 3) {
    const serialized = JSON.stringify(
      sites.map(s => [
        String(s.name || '').trim(),
        String(s.category || '').trim(),
        String(s.domain || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim(),
        String(s.description || '').trim()
      ])
    );
    js = js.replace(/const sites=\[[\s\S]*?\];/, `const sites=${serialized};`);
  }

  if (Array.isArray(films) && films.length > 0) {
    const serializedFilms = JSON.stringify(
      films.map(f => [Number(f.id) || 0, String(f.title || '').trim(), String(f.client || '').trim()])
    );
    js = js.replace(/const films=\[[\s\S]*?\];/, `const films=${serializedFilms};`);
  }

  fs.writeFileSync(workPath, js, 'utf8');
  return true;
}

// ---------------------------------------------------------------------------
// Health Telemetry (Never leaks API keys or secrets!)
// ---------------------------------------------------------------------------
async function getSystemHealth({ allowLocalSqlite, allowFileEdits }) {
  const supa = Boolean(supabaseConfig());
  const localDbExists = fs.existsSync(SQLITE_PATH);
  const localDbSize = localDbExists ? fs.statSync(SQLITE_PATH).size : 0;
  return {
    databaseMode: supa ? 'supabase' : (allowLocalSqlite ? 'local_sqlite' : 'unconfigured'),
    supabaseConfigured: supa,
    localSqliteSizeBytes: localDbSize,
    googleSheetsConfigured: Boolean(
      process.env.GOOGLE_SHEETS_SPREADSHEET_ID &&
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      String(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').includes('PRIVATE KEY')
    ),
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
    agencyNotificationEmail: String(process.env.AGENCY_NOTIFICATION_EMAIL || 'hello@d2cpilot.com'),
    resendFrom: String(process.env.RESEND_FROM || 'D2C Airlines <boarding@d2cpilot.in>'),
    adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD),
    allowFileEdits: Boolean(allowFileEdits)
  };
}

function timingSafeTextEqual(aStr, bStr) {
  const a = Buffer.from(String(aStr ?? ''), 'utf8');
  const b = Buffer.from(String(bStr ?? ''), 'utf8');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Unified HTTP Handler for /api/admin
// ---------------------------------------------------------------------------
export async function handleAdminRequest(req, body, { clientIp = '127.0.0.1', allowLocalSqlite = true, allowFileEdits = true, allowLocalDev = true } = {}) {
  loadLocalEnv(ROOT_DIR);
  const url = new URL(req.url || '/api/admin', 'http://127.0.0.1');
  const action = url.searchParams.get('action') || String(body?.action || '').trim();
  const isSecure = req.headers?.['x-forwarded-proto'] === 'https';

  // Auth status probe
  if (req.method === 'GET' && action === 'session') {
    const session = getAuthenticatedSession(req);
    const localBypassAvailable = Boolean(allowLocalDev && !process.env.ADMIN_PASSWORD && isLoopbackIp(clientIp));
    return {
      status: 200,
      payload: {
        ok: true,
        authenticated: Boolean(session),
        mode: process.env.ADMIN_PASSWORD ? 'password' : (localBypassAvailable ? 'local_dev' : 'unconfigured'),
        requiresUsername: Boolean(String(process.env.ADMIN_USERNAME || '').trim()),
        user: session ? session.sub : null
      }
    };
  }

  // Login endpoint
  if (req.method === 'POST' && action === 'login') {
    const configuredUser = String(process.env.ADMIN_USERNAME || '').trim();
    const configuredPw = String(process.env.ADMIN_PASSWORD || '');
    const suppliedUser = String(body?.username || '').trim();
    const suppliedPw = String(body?.password || '');

    if (configuredPw) {
      const pwOk = timingSafeTextEqual(suppliedPw, configuredPw);
      const userOk = configuredUser ? timingSafeTextEqual(suppliedUser.toLowerCase(), configuredUser.toLowerCase()) : true;
      if (!pwOk || !userOk) {
        return { status: 401, payload: { ok: false, error: configuredUser ? 'Invalid crew username or passcode.' : 'Invalid admin password.' } };
      }
    } else if (allowLocalDev && isLoopbackIp(clientIp) && body?.localDev === true) {
      // Explicit loopback dev session only when ADMIN_PASSWORD is unset locally
    } else {
      return {
        status: 503,
        payload: { ok: false, error: 'ADMIN_PASSWORD environment variable is not configured on this server.' }
      };
    }

    const token = signToken({ sub: configuredUser || 'D2C Crew Admin', exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC });
    return {
      status: 200,
      headers: { 'Set-Cookie': buildCookieHeader(token, SESSION_TTL_SEC, isSecure) },
      payload: { ok: true, authenticated: true }
    };
  }

  // Logout endpoint
  if (req.method === 'POST' && action === 'logout') {
    return {
      status: 200,
      headers: { 'Set-Cookie': buildCookieHeader('', 0, isSecure) },
      payload: { ok: true, authenticated: false }
    };
  }

  // Everything below requires valid authenticated session
  const session = getAuthenticatedSession(req);
  if (!session) {
    return { status: 401, payload: { ok: false, error: 'Authentication required. Sign in to access Control Tower.' } };
  }

  try {
    // Full dashboard snapshot
    if (req.method === 'GET' && (!action || action === 'dashboard')) {
      const [{ source, tickets }, health] = await Promise.all([
        listTicketsFromDb({ allowLocalSqlite }),
        getSystemHealth({ allowLocalSqlite, allowFileEdits })
      ]);
      const siteData = allowFileEdits ? readSiteSections() : null;
      const brands = allowFileEdits ? readBrandsList() : null;
      return {
        status: 200,
        payload: {
          ok: true,
          dbSource: source,
          tickets,
          health,
          siteData,
          brands
        }
      };
    }

    if (req.method === 'GET' && action === 'tickets') {
      const { source, tickets } = await listTicketsFromDb({ allowLocalSqlite });
      return { status: 200, payload: { ok: true, dbSource: source, tickets } };
    }

    if (req.method === 'POST' && action === 'ticket-create') {
      return await createTicketInDb(body, { allowLocalSqlite });
    }

    if ((req.method === 'PATCH' || req.method === 'POST') && action === 'ticket-update') {
      return await updateTicketInDb(body, { allowLocalSqlite });
    }

    if (req.method === 'DELETE' && action === 'ticket-delete') {
      const bookingId = url.searchParams.get('bookingId') || body?.bookingId;
      return await deleteTicketInDb(String(bookingId || '').trim(), { allowLocalSqlite });
    }

    // Content mutations require local writable filesystem
    if (!allowFileEdits) {
      return {
        status: 403,
        payload: { ok: false, readOnlyStaticFiles: true, error: 'Static file edits are disabled in serverless read-only deployment. Manage live leads in the Tickets tab or edit locally.' }
      };
    }

    if (req.method === 'POST' && action === 'brands-save') {
      const brands = writeBrandsList(body?.brands || []);
      return { status: 200, payload: { ok: true, brands, featuredCount: brands.filter(b => b.featured).length } };
    }

    if (req.method === 'POST' && action === 'faqs-save') {
      const faqs = saveFaqs(body?.faqs || []);
      return { status: 200, payload: { ok: true, faqs } };
    }

    if (req.method === 'POST' && action === 'services-save') {
      saveServicesAndIntro(body || {});
      return { status: 200, payload: { ok: true } };
    }

    if (req.method === 'POST' && action === 'contact-save') {
      const contact = saveContactSettings(body || {});
      return { status: 200, payload: { ok: true, contact } };
    }

    if (req.method === 'POST' && action === 'portfolio-save') {
      savePortfolioData(body || {});
      return { status: 200, payload: { ok: true } };
    }

    return { status: 400, payload: { ok: false, error: 'Unknown admin action.' } };
  } catch (err) {
    return { status: 500, payload: { ok: false, error: err.message || 'Internal server error.' } };
  }
}
