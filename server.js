/* server.js - Zero-dependency static file server for Xeno Tactic.
   Usage: node server.js [port]
   Serves files from the same directory as this script. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.argv[2], 10) || 8099;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.wav':  'audio/wav',
  '.mp3':  'audio/mpeg',
  '.ogg':  'audio/ogg',
  '.swf':  'application/x-shockwave-flash',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.ttf':  'font/ttf',
  '.xml':  'text/xml; charset=utf-8',
  '.txt':  'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map':  'application/json; charset=utf-8'
};

const server = http.createServer((req, res) => {
  // Decode URI and strip query/hash
  let urlPath = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  // Root = the version-select hub panel.
  if (urlPath === '/') urlPath = '/hub.html';

  // Resolve safely (prevent directory traversal)
  const filePath = path.resolve(ROOT, '.' + urlPath);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // Try index.html in directory
      const indexPath = path.join(filePath, 'index.html');
      fs.stat(indexPath, (err2, stat2) => {
        if (err2 || !stat2.isFile()) {
          res.writeHead(404);
          res.end('Not Found: ' + urlPath);
          return;
        }
        serveFile(indexPath, stat2.size, res);
      });
      return;
    }
    serveFile(filePath, stat.size, res);
  });
});

function serveFile(filePath, size, res) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': size,
    'Cache-Control': 'no-cache'
  });

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
  stream.on('error', () => { res.end(); });
}

// Listen on all interfaces so LAN devices can connect
const os = require('os');

// Port taken by a previous run? Reuse it instead of crashing: probe the
// live server, report, and exit cleanly so start.bat's pause shows a
// friendly note instead of an EADDRINUSE stack trace.
server.on('error', (er) => {
  if (er && er.code === 'EADDRINUSE') {
    const probe = http.get('http://127.0.0.1:' + PORT + '/', (res) => {
      res.resume();
      console.log('');
      console.log('   [i] Port ' + PORT + ' is already serving Xeno Tactic.');
      console.log('   [i] Reusing the running server - no second copy started.');
      console.log('   [i] Hub : http://127.0.0.1:' + PORT + '/');
      console.log('');
      process.exit(0);
    });
    probe.on('error', () => {
      console.error(er);
      process.exit(1);
    });
    return;
  }
  console.error(er);
  process.exit(1);
});

function getLanIp() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return '127.0.0.1';
}

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp();
  console.log('');
  console.log('  ============================================');
  console.log('   XENO TACTIC - Server running');
  console.log('  ============================================');
  console.log('');
  console.log('   Hub    : http://127.0.0.1:' + PORT + '/');
  console.log('   LAN    : http://' + lanIp + ':' + PORT + '/');
  console.log('');
  console.log('   Canvas : http://127.0.0.1:' + PORT + '/index.html');
  console.log('   Phaser : http://' + lanIp + ':' + PORT + '/phaser/index.html');
  console.log('   SWF    : http://' + lanIp + ':' + PORT + '/player/index.html');
  console.log('');
  console.log('   Other PCs on the same network can use the LAN address.');
  console.log('   Press Ctrl+C to stop.');
  console.log('');
});