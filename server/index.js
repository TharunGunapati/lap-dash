/*
 * Lap Dash server.
 * Stage 1: serves the game files and a health-check URL.
 * (Online rooms are added in stage 2.)
 */
'use strict';

const path = require('path');
const http = require('http');
const express = require('express');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');

// Render (and you) can open /healthz to check the server is awake.
app.get('/healthz', (req, res) => res.json({ ok: true }));

app.use(express.static(path.join(__dirname, '..', 'public')));

const server = http.createServer(app);
server.listen(PORT, () => {
  console.log(`Lap Dash is running: http://localhost:${PORT}`);
});
