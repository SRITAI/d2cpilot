import { handleAdminRequest } from '../lib/admin-handler.mjs';

export default async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method || '')) {
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed.' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = body ? JSON.parse(body) : {};
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload.' });
    }
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

  // Production serverless runtime requires ADMIN_PASSWORD and Supabase persistence; static repo files are read-only
  const result = await handleAdminRequest(req, body, {
    clientIp,
    allowLocalSqlite: false,
    allowFileEdits: false,
    allowLocalDev: false
  });

  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.payload);
}
