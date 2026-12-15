import { handleBoardingPassSubmission } from '../lib/lead-handler.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, confirmed: false, error: 'Method Not Allowed. Use POST.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, confirmed: false, error: 'Invalid JSON payload.' });
    }
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

  // Production serverless environments never have durable local SQLite — require Supabase Postgres
  const result = await handleBoardingPassSubmission(body, {
    clientIp,
    allowLocalSqlite: false
  });

  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.payload);
}
