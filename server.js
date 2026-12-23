'use strict';
const express = require('express');
const path = require('path');
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, 'public');

app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.status(200).type('text/plain').send('ok'));
app.use(express.static(publicDir, {
  etag: true,
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || filePath.endsWith('.json') || filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }
}));
app.use((_req, res) => res.status(404).sendFile(path.join(publicDir, '404.html'), err => {
  if (err) res.status(404).type('text/plain').send('Not found');
}));
app.listen(PORT, () => console.log('Stellar Command v30 běží na portu ' + PORT));
