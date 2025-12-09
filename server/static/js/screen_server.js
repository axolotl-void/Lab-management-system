// HTTP ingest (MPEG-TS) -> WebSocket fanout per channel (JSMpeg)
const http = require('http');
const WebSocket = require('ws');
const url = require('url');

const WS_PORT = 9001;   // viewer
const HTTP_PORT = 9002; // ingest

const channels = new Map();
const getChan = (pathname) => {
  const parts = (pathname || '').split('/').filter(Boolean);
  const ch = parts[1] || 'default';
  if (!channels.has(ch)) channels.set(ch, new Set());
  return ch;
};

// WS untuk viewer
const wss = new WebSocket.Server({ port: WS_PORT });
wss.on('connection', (ws, req) => {
  const ch = getChan(url.parse(req.url).pathname);
  channels.get(ch).add(ws);
  ws.on('close', () => channels.get(ch).delete(ws));
});

// HTTP untuk FFmpeg
const srv = http.createServer((req, res) => {
  if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }
  const ch = getChan(url.parse(req.url).pathname);
  const set = channels.get(ch);
  req.on('data', (chunk) => {
    for (const ws of set) if (ws.readyState === 1) ws.send(chunk);
  });
  req.on('end', () => res.end('ok'));
});
srv.listen(HTTP_PORT, () => {
  console.log(`HTTP ingest :${HTTP_PORT} | WS viewers :${WS_PORT}`);
});
