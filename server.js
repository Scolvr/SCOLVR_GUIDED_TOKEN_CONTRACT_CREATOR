/**
 * Minimal local server for manual QA.
 * - Serves /api/validate so fetch() calls from the client succeed
 * - Also serves static files from the current directory for convenience
 * Run: node server.js (no dependencies)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png'
};

const portFromEnv = process.env.PORT ? Number(process.env.PORT) : NaN;
const PORT = Number.isFinite(portFromEnv) && portFromEnv > 0 ? portFromEnv : 5173;

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';

  if (method === 'POST' && req.url && req.url.split('?')[0] === '/api/validate') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const stepId = typeof payload.stepId === 'string' ? payload.stepId : 'unknown';
        sendJSON(res, 200, { stepId, validity: 'valid', reasons: [] });
      } catch (error) {
        sendJSON(res, 400, { stepId: 'unknown', validity: 'invalid', reasons: ['Invalid JSON'] });
      }
    });
    req.on('error', () => {
      if (!res.headersSent) {
        sendJSON(res, 500, { stepId: 'unknown', validity: 'invalid', reasons: ['Failed to read request'] });
      }
    });
    return;
  }

  const baseURL = `http://localhost:${PORT}`;
  let pathname = '/';
  try {
    const parsedUrl = new URL(req.url || '/', baseURL);
    pathname = parsedUrl.pathname;
  } catch (error) {
    pathname = '/';
  }

  if (pathname === '/') {
    pathname = '/index.html';
  }

  const filePath = path.join(process.cwd(), pathname);

  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
