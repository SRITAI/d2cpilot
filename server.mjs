import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalEnv, handleBoardingPassSubmission } from './lib/lead-handler.mjs';
import { handleAdminRequest } from './lib/admin-handler.mjs';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
loadLocalEnv(ROOT_DIR);

const PORT = Number(process.env.PORT || 8765);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const BLOCKED_PREFIXES = ['/private', '/lib', '/api', '/supabase', '/.env', '/server.mjs'];

function readJsonBody(req, limitBytes = 32 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const reqPath = decodeURIComponent(url.pathname);

  if (reqPath === '/api/boarding-pass') {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed. Use POST.' }));
      return;
    }
    try {
      const body = await readJsonBody(req);
      const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const result = await handleBoardingPassSubmission(body, { clientIp, allowLocalSqlite: true });
      res.writeHead(result.status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(result.payload));
    } catch (err) {
      const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, confirmed: false, error: err.message }));
    }
    return;
  }

  if (reqPath === '/api/admin') {
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method || '')) {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed.' }));
      return;
    }
    try {
      const body = req.method === 'GET' ? {} : await readJsonBody(req, 256 * 1024);
      const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const result = await handleAdminRequest(req, body, {
        clientIp,
        allowLocalSqlite: true,
        allowFileEdits: true,
        allowLocalDev: true
      });
      res.writeHead(result.status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(result.headers || {})
      });
      res.end(JSON.stringify(result.payload));
    } catch (err) {
      const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  // Never serve server files, env files, or local database directory over HTTP
  const lower = reqPath.toLowerCase();
  if (BLOCKED_PREFIXES.some(p => lower === p || lower.startsWith(p + '/')) || lower.endsWith('.db') || lower.endsWith('.sql') || lower.endsWith('.env')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT_DIR, relPath);
  if (!fullPath.startsWith(ROOT_DIR + path.sep) && fullPath !== path.join(ROOT_DIR, 'index.html')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let target = fullPath;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  if (ext === '.mp4') {
    const size = fs.statSync(target).size;
    const range = req.headers.range;
    const headers = {'Content-Type':'video/mp4','Accept-Ranges':'bytes'};
    let start=0, end=size-1;
    if(range){
      const match=/^bytes=([0-9]*)-([0-9]*)$/.exec(range);
      if(match){
        start=match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
        if(match[1] && match[2]) end=Math.min(end,Number(match[2]));
      }
      if(!match || start>end || start>=size){
        res.writeHead(416,{'Content-Range':'bytes */'+size});
        return res.end();
      }
      headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
    }
    headers['Content-Length']=end-start+1;
    res.writeHead(range?206:200,headers);
    if(req.method==='HEAD') return res.end();
    const media=fs.createReadStream(target,{start,end});
    media.on('error',()=>res.destroy());
    res.once('close',()=>media.destroy());
    return media.pipe(res);
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`D2CPilot server listening on http://127.0.0.1:${PORT}`);
});
