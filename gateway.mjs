import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_PORT = Number(process.env.PORT || 8080);
const SERVER_PORT = Number(process.env.INTERNAL_SERVER_PORT || 4000);
const CLIENT_PORT = Number(process.env.INTERNAL_CLIENT_PORT || 3006);

const isWin = process.platform === 'win32';

function isBackendPath(url = '/') {
  return (
    url.startsWith('/socket.io') ||
    url.startsWith('/health') ||
    url.startsWith('/rooms') ||
    url.startsWith('/api/room')
  );
}

// 1. Launch Authoritative Socket.io Server (tuned for Render 512MB free tier)
const serverProc = spawn(process.execPath, [path.join(__dirname, 'server', 'dist', 'index.js')], {
  cwd: path.join(__dirname, 'server'),
  env: {
    ...process.env,
    PORT: String(SERVER_PORT),
    CLIENT_URL: '*',
    NODE_OPTIONS: process.env.SERVER_NODE_OPTIONS || '--max-old-space-size=160',
  },
  stdio: 'inherit',
});

// 2. Launch Next.js Production Server directly via Node (no shell wrapper)
const nextCli = path.join(__dirname, 'node_modules', 'next', 'dist', 'bin', 'next');
const clientProc = spawn(
  process.execPath,
  [nextCli, 'start', '-p', String(CLIENT_PORT), '-H', '127.0.0.1'],
  {
    cwd: path.join(__dirname, 'client'),
    env: {
      ...process.env,
      PORT: String(CLIENT_PORT),
      NODE_OPTIONS: process.env.CLIENT_NODE_OPTIONS || '--max-old-space-size=224',
    },
    stdio: 'inherit',
  }
);

// 3. Unified Single-Origin HTTP + WebSocket Reverse Proxy
const proxyServer = http.createServer((req, res) => {
  const targetPort = isBackendPath(req.url) ? SERVER_PORT : CLIENT_PORT;
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: targetPort,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${targetPort}`,
        'x-forwarded-host': req.headers.host || '',
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
    }
    res.end('Upstream service starting, please refresh in a moment...');
  });

  req.pipe(proxyReq, { end: true });
});

// Raw TCP WebSocket Upgrade Forwarding (supports Socket.io WSS over HTTPS seamlessly!)
proxyServer.on('upgrade', (req, socket, head) => {
  const targetPort = isBackendPath(req.url) ? SERVER_PORT : CLIENT_PORT;
  const upstream = net.connect(targetPort, '127.0.0.1', () => {
    const rawHeaders = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const v = req.rawHeaders[i + 1];
      if (k.toLowerCase() === 'host') {
        rawHeaders.push(`${k}: 127.0.0.1:${targetPort}`);
      } else {
        rawHeaders.push(`${k}: ${v}`);
      }
    }
    const headerBlock =
      `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n` +
      rawHeaders.join('\r\n') +
      '\r\n\r\n';
    upstream.write(headerBlock);
    if (head && head.length > 0) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

proxyServer.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(
    `[METROPOLIS GATEWAY] Unified single-origin server ready at http://localhost:${PUBLIC_PORT} (Next.js :${CLIENT_PORT} + Socket.io :${SERVER_PORT})`
  );
});

function shutdown() {
  proxyServer.close();
  serverProc.kill('SIGTERM');
  clientProc.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
