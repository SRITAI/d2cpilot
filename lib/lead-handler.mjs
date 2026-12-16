import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PRIVATE_DIR = path.join(ROOT_DIR, 'private');
const SQLITE_PATH = path.join(PRIVATE_DIR, 'boarding-passes.db');

const ALLOWED_AD_SPEND = new Set([
  'Not specified',
  'Not running ads yet',
  'Below ₹50,000',
  '₹50,000 – ₹2 Lakhs',
  '₹2 – ₹5 Lakhs',
  '₹5 – ₹10 Lakhs',
  '₹10 Lakhs+'
]);

const ALLOWED_TURBULENCE = new Set([
  'High Customer Acquisition Cost',
  'Low ROAS',
  'Poor Website Conversions',
  'Creative Fatigue',
  'Marketplace Growth',
  'Quick Commerce',
  'Scaling Issues',
  'Honestly, No Idea.'
]);

// Sliding-window in-memory rate limit per IP hash (6 attempts / 10 minutes)
const rateBuckets = new Map();

export function loadLocalEnv(rootDir = ROOT_DIR) {
  const envFile = path.join(rootDir, '.env');
  if (!fs.existsSync(envFile)) return;
  const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function hashIp(ip) {
  const secret = process.env.BOARDING_PASS_SECRET || 'd2c-airlines-local-salt';
  return crypto.createHmac('sha256', secret).update(String(ip || 'unknown')).digest('hex').slice(0, 24);
}

function checkRateLimit(ipHash) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxReqs = 6;
  const history = (rateBuckets.get(ipHash) || []).filter(ts => now - ts < windowMs);
  if (history.length >= maxReqs) {
    rateBuckets.set(ipHash, history);
    return false;
  }
  history.push(now);
  rateBuckets.set(ipHash, history);
  return true;
}

function formatIssuedDateIST(date = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  }).format(date);
}

function generateBookingRefs(brandNorm) {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
  const bookingId = `D2C-${yy}${mm}-${randHex}`;

  const secret = process.env.BOARDING_PASS_SECRET || 'd2c-airlines-dev-secret';
  const verifyRef = crypto
    .createHmac('sha256', secret)
    .update(`${bookingId}:${brandNorm}`)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();

  return { bookingId, verifyRef, qrPayload: `D2C-PASS:${bookingId}|REF:${verifyRef}` };
}

function validateAndSanitize(body) {
  if (!body || typeof body !== 'object') {
    return { error: 'Invalid JSON request payload.', status: 400 };
  }

  // Honeypot anti-spam check
  if (typeof body.hpWebsite === 'string' && body.hpWebsite.trim().length > 0) {
    return { error: 'Spam protection triggered. Please refresh and submit again.', status: 400 };
  }

  // Sub-400ms automated bot submission guard (allows fast Playwright tests >= 400ms)
  if (typeof body.openedAt === 'number' && Number.isFinite(body.openedAt)) {
    const elapsed = Date.now() - body.openedAt;
    if (elapsed >= 0 && elapsed < 350) {
      return { error: 'Submission arrived too quickly. Please review your details and submit again.', status: 400 };
    }
  }

  const passengerName = String(body.passengerName || '').replace(/\s+/g, ' ').trim();
  const brandName = String(body.brandName || '').replace(/\s+/g, ' ').trim();
  const boardingLocation = String(body.boardingLocation || '').replace(/\s+/g, ' ').trim();
  const contactNumber = String(body.contactNumber || '').replace(/\s+/g, ' ').trim();
  const email = String(body.email || '').trim();
  const adSpendRaw = String(body.adSpend || 'Not specified').trim();
  const adSpend = ALLOWED_AD_SPEND.has(adSpendRaw) ? adSpendRaw : 'Not specified';
  const leadSource = String(body.leadSource || 'd2c_airlines_header_free_ticket').slice(0, 64);

  if (passengerName.length < 2 || passengerName.length > 80) {
    return { error: 'Please provide a valid Passenger Name (2–80 characters).', status: 400 };
  }
  if (brandName.length < 2 || brandName.length > 90) {
    return { error: 'Please provide a valid Brand Name (2–90 characters).', status: 400 };
  }
  if (boardingLocation.length < 3 || boardingLocation.length > 160) {
    return { error: 'Please provide your Website URL or Instagram handle.', status: 400 };
  }

  const digits = contactNumber.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return { error: 'Please provide a valid 10–15 digit WhatsApp contact number.', status: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    return { error: 'Please provide a valid email address.', status: 400 };
  }
  if (body.consent !== true) {
    return { error: 'Consent is required before issuing your free brand audit boarding pass.', status: 400 };
  }

  const rawTurb = Array.isArray(body.turbulence) ? body.turbulence : [];
  const turbulence = [...new Set(rawTurb.map(v => String(v || '').trim()).filter(v => ALLOWED_TURBULENCE.has(v)))];

  const firstName = passengerName.split(' ')[0];
  const emailNorm = email.toLowerCase();
  const brandNorm = brandName.toLowerCase().replace(/\s+/g, ' ');

  return {
    record: {
      passengerName,
      firstName,
      brandName,
      boardingLocation,
      contactNumber,
      phoneNorm: digits.slice(-10),
      email,
      emailNorm,
      brandNorm,
      adSpend,
      turbulence,
      leadSource,
      consent: true
    }
  };
}

// ---------------------------------------------------------------------------
// Storage 1: Supabase PostgreSQL REST (Service Role / Secret Key, Server-Side Only)
// ---------------------------------------------------------------------------
export function buildSupabaseHeaders(key, extra = {}) {
  const cleanKey = String(key || '').trim();
  const headers = { apikey: cleanKey, ...extra };
  // Modern sb_secret_ keys are opaque tokens rather than JWTs; only attach Bearer for legacy JWT keys
  if (cleanKey.startsWith('eyJ')) headers.Authorization = `Bearer ${cleanKey}`;
  return headers;
}

async function storeInSupabase(record, booking, ipHash) {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return { configured: false };

  const headers = buildSupabaseHeaders(key, {
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  });

  // Duplicate submission guard: same email + normalized brand within 24 hours
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const dupQuery = `${url}/rest/v1/boarding_passes?select=booking_id,issued_on&email_norm=eq.${encodeURIComponent(record.emailNorm)}&brand_norm=eq.${encodeURIComponent(record.brandNorm)}&created_at=gte.${encodeURIComponent(cutoffIso)}&limit=1`;
  const dupRes = await fetch(dupQuery, { headers });
  if (!dupRes.ok) {
    const errText = await dupRes.text();
    throw new Error(`Supabase duplicate lookup failed (${dupRes.status}): ${errText}`);
  }
  const existing = await dupRes.json();
  if (Array.isArray(existing) && existing.length > 0) {
    return { configured: true, duplicate: existing[0] };
  }

  const row = {
    booking_id: booking.bookingId,
    verify_ref: booking.verifyRef,
    passenger_name: record.passengerName,
    first_name: record.firstName,
    brand_name: record.brandName,
    boarding_location: record.boardingLocation,
    contact_number: record.contactNumber,
    email: record.email,
    ad_spend: record.adSpend,
    turbulence: record.turbulence,
    lead_source: record.leadSource,
    consent: true,
    client_ip_hash: ipHash,
    issued_on: booking.issuedOn
  };

  const insRes = await fetch(`${url}/rest/v1/boarding_passes`, {
    method: 'POST',
    headers,
    body: JSON.stringify(row)
  });
  if (!insRes.ok) {
    const errText = await insRes.text();
    throw new Error(`Supabase insert failed (${insRes.status}): ${errText}`);
  }
  return { configured: true, saved: true };
}

// ---------------------------------------------------------------------------
// Storage 2: Local Node SQLite Database (`private/boarding-passes.db`)
// ---------------------------------------------------------------------------
let sqliteModulePromise = null;
async function getSqliteDb() {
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
    CREATE INDEX IF NOT EXISTS idx_bp_dup ON boarding_passes(email_norm, brand_norm, created_at);
  `);
  return db;
}

async function storeInLocalSqlite(record, booking, ipHash) {
  const db = await getSqliteDb();
  try {
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const dupStmt = db.prepare(
      'SELECT booking_id, issued_on FROM boarding_passes WHERE email_norm = ? AND brand_norm = ? AND created_at >= ? LIMIT 1'
    );
    const existing = dupStmt.get(record.emailNorm, record.brandNorm, cutoffIso);
    if (existing) {
      return { duplicate: existing };
    }

    const insStmt = db.prepare(`
      INSERT INTO boarding_passes (
        booking_id, verify_ref, passenger_name, first_name, brand_name, boarding_location,
        contact_number, phone_norm, email, email_norm, brand_norm, ad_spend,
        turbulence_json, lead_source, consent, client_ip_hash, issued_on, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    insStmt.run(
      booking.bookingId,
      booking.verifyRef,
      record.passengerName,
      record.firstName,
      record.brandName,
      record.boardingLocation,
      record.contactNumber,
      record.phoneNorm,
      record.email,
      record.emailNorm,
      record.brandNorm,
      record.adSpend,
      JSON.stringify(record.turbulence),
      record.leadSource,
      ipHash,
      booking.issuedOn,
      booking.createdAt
    );
    return { saved: true };
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// Google Sheets Append via RS256 Service Account JWT + OAuth2 Token
// ---------------------------------------------------------------------------
async function syncGoogleSheets(record, booking) {
  const sheetId = String(process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '');
  const svcEmail = String(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '');
  const rawKey = String(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  const range = String(process.env.GOOGLE_SHEETS_RANGE || 'Sheet1!A:K');

  if (!sheetId || !svcEmail || !rawKey.includes('PRIVATE KEY')) {
    return 'skipped_missing_credentials';
  }

  try {
    const now = Math.floor(Date.now() / 1000);
    const b64u = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const unsigned = `${b64u({ alg: 'RS256', typ: 'JWT' })}.${b64u({
      iss: svcEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    })}`;
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(rawKey).toString('base64url');
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${sig}`
      })
    });
    if (!tokenRes.ok) return 'error_oauth_token';
    const tokenJson = await tokenRes.json();

    const rowValues = [[
      booking.bookingId,
      booking.createdAt,
      record.passengerName,
      record.brandName,
      record.boardingLocation,
      record.contactNumber,
      record.email,
      record.adSpend,
      record.turbulence.join(', ') || 'None specified',
      record.leadSource,
      'TRUE'
    ]];

    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const appendRes = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ values: rowValues })
    });
    return appendRes.ok ? 'synced' : `error_http_${appendRes.status}`;
  } catch {
    return 'error_network';
  }
}

// ---------------------------------------------------------------------------
// Email Notifications via Resend REST API (Agency Lead Alert + Passenger Pass)
// ---------------------------------------------------------------------------
async function sendEmails(record, booking) {
  const apiKey = String(process.env.RESEND_API_KEY || '');
  const from = String(process.env.RESEND_FROM || 'D2C Airlines <boarding@d2cpilot.in>');
  const agencyTo = String(process.env.AGENCY_NOTIFICATION_EMAIL || 'hello@d2cpilot.com');

  if (!apiKey) {
    return { agencyEmail: 'skipped_missing_credentials', customerEmail: 'skipped_missing_credentials' };
  }

  const sendOne = async (to, subject, html, text) => {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ from, to: [to], subject, html, text })
      });
      return res.ok ? 'sent' : `error_http_${res.status}`;
    } catch {
      return 'error_network';
    }
  };

  const escapeHtml = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const agencyStatus = agencyTo
    ? await sendOne(
        agencyTo,
        `[D2C Airlines Lead] ${record.brandName} checked in (${booking.bookingId})`,
        `<h2>New FREE Brand Audit Boarding Pass Issued</h2>
         <p><strong>Booking ID:</strong> ${escapeHtml(booking.bookingId)}<br>
         <strong>Passenger:</strong> ${escapeHtml(record.passengerName)}<br>
         <strong>Brand:</strong> ${escapeHtml(record.brandName)}<br>
         <strong>URL / IG:</strong> ${escapeHtml(record.boardingLocation)}<br>
         <strong>WhatsApp:</strong> ${escapeHtml(record.contactNumber)}<br>
         <strong>Email:</strong> ${escapeHtml(record.email)}<br>
         <strong>Monthly Ad Spend:</strong> ${escapeHtml(record.adSpend)}<br>
         <strong>Turbulence:</strong> ${escapeHtml(record.turbulence.join(', ') || 'None specified')}<br>
         <strong>Timestamp:</strong> ${escapeHtml(booking.createdAt)}</p>`,
        `New Lead: ${record.passengerName} (${record.brandName}) | Ref: ${booking.bookingId} | WhatsApp: ${record.contactNumber}`
      )
    : 'skipped_missing_agency_email';

  const customerStatus = await sendOne(
    record.email,
    `Welcome Aboard, ${record.firstName}! Your D2C Airlines Boarding Pass (${booking.bookingId})`,
    `<div style="font-family:Arial,sans-serif;background:#faf2df;border:2px solid #181613;padding:24px;max-width:600px;color:#181613">
       <div style="background:#ffcb21;padding:10px 14px;border-bottom:2px solid #181613;font-weight:900">D2C AIRLINES — OFFICIAL BRAND BOARDING PASS</div>
       <h1 style="font-size:22px;color:#b2261c;margin:16px 0 8px">WELCOME ABOARD, ${escapeHtml(record.firstName.toUpperCase())}!</h1>
       <p>Your brand <strong>${escapeHtml(record.brandName)}</strong> has successfully checked in for a FREE Brand Audit.</p>
       <table style="width:100%;border-collapse:collapse;margin:14px 0;background:#fffdf6;border:1.5px solid #181613">
         <tr><td style="padding:8px;border:1px solid #181613"><strong>BOOKING ID</strong></td><td style="padding:8px;border:1px solid #181613">${escapeHtml(booking.bookingId)}</td></tr>
         <tr><td style="padding:8px;border:1px solid #181613"><strong>ROUTE</strong></td><td style="padding:8px;border:1px solid #181613">LOW ROAS &rarr; SMARTER GROWTH</td></tr>
         <tr><td style="padding:8px;border:1px solid #181613"><strong>FLIGHT / SEAT</strong></td><td style="padding:8px;border:1px solid #181613">D2C-001 · 01A · GATE ROI</td></tr>
         <tr><td style="padding:8px;border:1px solid #181613"><strong>ISSUED ON</strong></td><td style="padding:8px;border:1px solid #181613">${escapeHtml(booking.issuedOn)}</td></tr>
         <tr><td style="padding:8px;border:1px solid #181613"><strong>STATUS</strong></td><td style="padding:8px;border:1px solid #181613;color:#b2261c;font-weight:bold">CONFIRMED</td></tr>
       </table>
       <p><em>“Please keep your expectations high and your unnecessary ad spend low.”</em></p>
       <p style="font-size:12px;color:#544b3f">Need fast updates? Chat with your pilot on WhatsApp: +91 99925 11325</p>
     </div>`,
    `WELCOME ABOARD, ${record.firstName}!\nBooking ID: ${booking.bookingId}\nBrand: ${record.brandName}\nRoute: LOW ROAS -> SMARTER GROWTH\nStatus: CONFIRMED\nWhatsApp Pilot: +91 99925 11325`
  );

  return { agencyEmail: agencyStatus, customerEmail: customerStatus };
}

// ---------------------------------------------------------------------------
// Unified Submission Processor (called by server.mjs and api/boarding-pass.js)
// ---------------------------------------------------------------------------
export async function handleBoardingPassSubmission(rawBody, { clientIp = '127.0.0.1', allowLocalSqlite = true } = {}) {
  loadLocalEnv();

  const ipHash = hashIp(clientIp);
  if (!checkRateLimit(ipHash)) {
    return {
      status: 429,
      payload: { ok: false, confirmed: false, error: 'Too many check-in attempts. Please wait a few minutes before retrying.' }
    };
  }

  const parsed = validateAndSanitize(rawBody);
  if (parsed.error) {
    return {
      status: parsed.status,
      payload: { ok: false, confirmed: false, error: parsed.error }
    };
  }

  const { record } = parsed;
  const now = new Date();
  const booking = {
    ...generateBookingRefs(record.brandNorm),
    issuedOn: formatIssuedDateIST(now),
    createdAt: now.toISOString()
  };

  let dbUsed = null;
  const requireSupabase = String(process.env.REQUIRE_SUPABASE || '').toLowerCase() === 'true' || !allowLocalSqlite;

  try {
    const supaResult = await storeInSupabase(record, booking, ipHash);
    if (supaResult.configured) {
      if (supaResult.duplicate) {
        return {
          status: 409,
          payload: {
            ok: false,
            confirmed: false,
            error: `A boarding pass for ${record.brandName} (${record.email}) was already issued recently (Booking ID: ${supaResult.duplicate.booking_id}).`
          }
        };
      }
      dbUsed = 'supabase';
    } else if (requireSupabase) {
      return {
        status: 503,
        payload: {
          ok: false,
          confirmed: false,
          error: 'Lead database credentials are not configured yet (missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY). Ticket confirmation is disabled until persistent storage is connected.',
          missingCredentials: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
        }
      };
    } else {
      const localResult = await storeInLocalSqlite(record, booking, ipHash);
      if (localResult.duplicate) {
        return {
          status: 409,
          payload: {
            ok: false,
            confirmed: false,
            error: `A boarding pass for ${record.brandName} (${record.email}) was already issued recently (Booking ID: ${localResult.duplicate.booking_id}).`
          }
        };
      }
      dbUsed = 'local_sqlite';
    }
  } catch (err) {
    return {
      status: 502,
      payload: {
        ok: false,
        confirmed: false,
        error: `Failed to store lead in backend database (${err.message}). No confirmed ticket was issued.`
      }
    };
  }

  const [sheetsStatus, emailStatuses] = await Promise.all([
    syncGoogleSheets(record, booking),
    sendEmails(record, booking)
  ]);

  // If Supabase stored it, update sync flags non-blockingly when applicable
  if (dbUsed === 'supabase') {
    const url = String(process.env.SUPABASE_URL).replace(/\/+$/, '');
    const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY).trim();
    fetch(`${url}/rest/v1/boarding_passes?booking_id=eq.${encodeURIComponent(booking.bookingId)}`, {
      method: 'PATCH',
      headers: buildSupabaseHeaders(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        google_sheets_synced: sheetsStatus === 'synced',
        agency_email_sent: emailStatuses.agencyEmail === 'sent',
        customer_email_sent: emailStatuses.customerEmail === 'sent'
      })
    }).catch(() => {});
  }

  const integrations = {
    database: dbUsed,
    googleSheets: sheetsStatus,
    agencyEmail: emailStatuses.agencyEmail,
    customerEmail: emailStatuses.customerEmail
  };

  return {
    status: 201,
    payload: {
      ok: true,
      confirmed: true,
      bookingId: booking.bookingId,
      ticket: {
        bookingId: booking.bookingId,
        verifyRef: booking.verifyRef,
        qrPayload: booking.qrPayload,
        issuedOn: booking.issuedOn,
        createdAt: booking.createdAt,
        passengerName: record.passengerName,
        firstName: record.firstName,
        brandName: record.brandName,
        email: record.email,
        flight: 'D2C-001',
        seat: '01A',
        gate: 'ROI',
        fare: '₹0.00',
        integrations
      }
    }
  };
}
