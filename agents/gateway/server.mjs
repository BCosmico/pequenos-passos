// Authenticated REST gateway, bound to loopback only. Never logs bodies, queries or tokens.
import http from 'node:http';
import { LIMITS, matchRoute, knownPath } from '../contracts/index.mjs';

const LOOPBACK = new Set(['127.0.0.1', '::1']);
const send = (res, status, body, headers = {}) => {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(data);
};
const fail = (res, status, code, message, headers) => send(res, status, { error: { code, message } }, headers);

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > max) return reject(Object.assign(new Error('too large'), { status: 413 }));
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > max) { chunks.length = 0; reject(Object.assign(new Error('too large'), { status: 413 })); return; } // keep draining, store nothing
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createGateway({ service, identities, host = '127.0.0.1', port = 0, maxBodyBytes = LIMITS.restBodyBytes,
  allowedOrigins = [], rateLimitPerMinute = 120, log = () => {}, clock = () => Date.now() }) {
  if (!LOOPBACK.has(host)) throw new Error('The gateway only binds to loopback addresses (127.0.0.1 or ::1)');
  const buckets = new Map();
  const limited = id => {
    const now = clock(), b = buckets.get(id) ?? { start: now, n: 0 };
    if (now - b.start >= 60000) { b.start = now; b.n = 0; }
    b.n++; buckets.set(id, b);
    return b.n > rateLimitPerMinute;
  };

  const server = http.createServer(async (req, res) => {
    const started = clock();
    let agentId = null, route = '-';
    const done = status => log({ ts: new Date().toISOString(), agentId, method: req.method, route, status, ms: clock() - started });
    try {
      const actual = server.address();
      const okHosts = new Set([`127.0.0.1:${actual.port}`, `localhost:${actual.port}`, `[::1]:${actual.port}`]);
      if (!okHosts.has(String(req.headers.host ?? '').toLowerCase())) { fail(res, 403, 'host_not_allowed', 'Unexpected Host header'); return done(403); }
      if (req.headers.origin !== undefined && !allowedOrigins.includes(req.headers.origin)) { fail(res, 403, 'origin_not_allowed', 'Browser origins are not allowed'); return done(403); }
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname === '/healthz' && req.method === 'GET') { send(res, 200, { ok: true }); return done(200); }

      const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(req.headers.authorization ?? '');
      const identity = m ? identities.authenticate(m[1]) : null;
      if (!identity) { fail(res, 401, 'unauthorized', 'Missing, invalid or revoked credentials', { 'WWW-Authenticate': 'Bearer' }); return done(401); }
      agentId = identity.agentId;
      if (limited(agentId)) { fail(res, 429, 'rate_limited', 'Too many requests', { 'Retry-After': '60' }); return done(429); }

      const matched = matchRoute(req.method, url.pathname);
      if (!matched) {
        if (knownPath(url.pathname)) { fail(res, 405, 'method_not_allowed', 'Method not allowed'); return done(405); }
        fail(res, 404, 'not_found', 'Not found'); return done(404);
      }
      if (matched.badRequest) { fail(res, 400, 'bad_request', 'Malformed path'); return done(400); }
      route = matched.tool.name;
      let input = {};
      if (req.method === 'POST') {
        if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) { fail(res, 415, 'unsupported_media_type', 'Use application/json'); return done(415); }
        let raw;
        try { raw = await readBody(req, maxBodyBytes); } catch (e) { fail(res, e.status ?? 400, 'payload_too_large', 'Body too large', { Connection: 'close' }); return done(413); }
        try { input = raw ? JSON.parse(raw) : {}; } catch { fail(res, 400, 'invalid_json', 'Body is not valid JSON'); return done(400); }
        if (input === null || typeof input !== 'object' || Array.isArray(input)) { fail(res, 400, 'invalid_input', 'Input must be an object'); return done(400); }
      } else {
        for (const [k, v] of url.searchParams) input[k] = k === 'limit' && /^\d+$/.test(v) ? Number(v) : v;
      }
      for (const [k, v] of Object.entries(matched.params)) {
        if (k in input && input[k] !== v) { fail(res, 400, 'invalid_input', `${k} in body conflicts with the path`); return done(400); }
        input[k] = v;
      }
      const { status, body } = await service.call(identity, matched.tool.name, input);
      send(res, status, body); done(status);
    } catch {
      try { fail(res, 500, 'internal_error', 'Internal error'); } catch { /* socket gone */ }
      done(500);
    }
  });
  server.requestTimeout = 10000; server.headersTimeout = 5000;
  return {
    server,
    listen: () => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server.address())); }),
    close: () => new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); }),
  };
}
