import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3210);
const localIPs = Object.values(networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const host = (req.headers.host || '').split(':')[0];
  if (!['127.0.0.1', 'localhost', '[::1]', ...localIPs].includes(host)) { res.writeHead(403).end('Local network access only'); return; }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url, `http://127.0.0.1:${port}`).pathname);
    if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true,"local":true}'); return; }
    const asset = pathname.startsWith('/peases/');
    const base = path.join(root, asset ? 'peases' : 'public');
    const file = path.resolve(base, asset ? pathname.slice(8) : pathname === '/' ? 'index.html' : pathname.slice(1));
    if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': `${types[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'",
      'Permissions-Policy': 'camera=(), microphone=(), display-capture=(self)'
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end('Not found'); }
});
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Open http://127.0.0.1:${port} or set PORT to another number.` : error); process.exitCode = 1; });
server.listen(port, '0.0.0.0', () => {
  const url = `http://127.0.0.1:${port}`;
  for (const ip of localIPs) console.log(`  Phone / local network: http://${ip}:${port}`);
  console.log(`\n  KNIGHTSHIFT — local chess lab\n  ${url}\n\n  Screen capture and analysis stay on this PC.\n  Press Ctrl+C to stop.\n`);
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
});
