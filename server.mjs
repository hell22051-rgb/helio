import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, esRutaApi } from './api.js';

const RAIZ = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const PUERTO = Number(process.env.PORT) || 3000;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const CABECERAS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(self), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
};

function conCabeceras(extra) {
  return { ...CABECERAS, ...extra };
}

function ipDe(req) {
  const xf = req.headers['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  if (req.headers['cf-connecting-ip']) return String(req.headers['cf-connecting-ip']).trim();
  return req.socket.remoteAddress || '0.0.0.0';
}

async function aRequest(req) {
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((x) => h.append(k, x));
    else if (v != null) h.set(k, String(v));
  }
  const partes = [];
  for await (const c of req) partes.push(c);
  const cuerpo = partes.length ? Buffer.concat(partes) : undefined;
  return new Request(`http://${req.headers.host || 'localhost'}${req.url}`, {
    method: req.method,
    headers: h,
    body: cuerpo,
  });
}

function noEncontrado(res) {
  res.writeHead(404, conCabeceras({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }));
  res.end('404');
}

async function estatico(req, res, url) {
  let ruta = decodeURIComponent(url.pathname);
  if (ruta.endsWith('/')) ruta += 'index.html';

  let destino = resolve(join(RAIZ, ruta));
  if (destino !== RAIZ && !destino.startsWith(RAIZ + sep)) return noEncontrado(res);

  let info = await stat(destino).catch(() => null);
  if (info && info.isDirectory()) {
    destino = join(destino, 'index.html');
    info = await stat(destino).catch(() => null);
  }
  if (!info || !info.isFile()) return noEncontrado(res);

  const ext = extname(destino).toLowerCase();
  res.writeHead(200, conCabeceras({
    'Content-Type': TIPOS[ext] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  }));
  if (req.method === 'HEAD') return res.end();
  createReadStream(destino).pipe(res);
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (esRutaApi(url)) {
      const r = await handle(await aRequest(req), { ip: ipDe(req) });
      res.writeHead(r.status, conCabeceras(Object.fromEntries(r.headers)));
      res.end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return noEncontrado(res);
    await estatico(req, res, url);
  } catch {
    res.writeHead(500, conCabeceras({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Error interno');
  }
});

servidor.listen(PUERTO, () => {
  console.log(`http://localhost:${PUERTO}`);
});