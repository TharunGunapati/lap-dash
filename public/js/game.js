/*
 * Lap Dash — browser game (stage 1: single-player practice).
 * Draws everything with the HTML canvas, so no image files are needed.
 */
(function () {
  'use strict';

  const S = window.RaceShared;
  const T = S.track;
  const DT = 1 / 60; // physics runs at a fixed 60 steps per second
  const CAR_COLORS = ['#e63946', '#2a9df4', '#ffb703', '#8ac926'];

  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');

  // ===========================================================================
  // Input: keyboard + touch buttons
  // ===========================================================================
  const keys = new Set();
  const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'ShiftLeft', 'ShiftRight'];
  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pointers.clear(); });

  // Touch: we remember every finger that started on a control button and,
  // each frame, check which button it is over. Sliding a finger from ◀ to ▶
  // therefore works without lifting it.
  const pointers = new Map();
  const btn = { left: $('btn-left'), right: $('btn-right'), boost: $('btn-boost') };
  for (const el of Object.values(btn)) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  window.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  document.addEventListener('gesturestart', (e) => e.preventDefault()); // stop iOS pinch-zoom

  function pressed(el) {
    if (pointers.size === 0) return false;
    const r = el.getBoundingClientRect();
    const pad = 14;
    for (const p of pointers.values()) {
      if (p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad) return true;
    }
    return false;
  }

  function readInput() {
    const tl = pressed(btn.left);
    const tr = pressed(btn.right);
    const tb = pressed(btn.boost);
    btn.left.classList.toggle('down', tl);
    btn.right.classList.toggle('down', tr);
    btn.boost.classList.toggle('down', tb);
    const left = tl || keys.has('ArrowLeft') || keys.has('KeyA');
    const right = tr || keys.has('ArrowRight') || keys.has('KeyD');
    const boost = tb || keys.has('Space') || keys.has('ArrowUp') || keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight');
    return { steer: (right ? 1 : 0) - (left ? 1 : 0), boost };
  }

  // ===========================================================================
  // Screen size and camera
  // ===========================================================================
  const view = { w: 0, h: 0, dpr: 1, scale: 0.5 };
  const cam = { x: T.points[0].x, y: T.points[0].y };
  let trackLayer = null; // pre-drawn track image
  let trackRes = 0;

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    // Show about 620 world units vertically (less zoomed-in on big screens).
    view.scale = Math.max(0.3, Math.min(1.1, view.h / 620, view.w / 1100));
    const res = Math.max(0.5, Math.min(1, view.scale * view.dpr));
    if (!trackLayer || Math.abs(res - trackRes) > 0.05) {
      trackRes = res;
      trackLayer = renderTrackLayer(res);
    }
  }
  window.addEventListener('resize', resize);

  // ===========================================================================
  // Track drawing (done once into an off-screen canvas)
  // ===========================================================================
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function trackPath() {
    const p = new Path2D();
    T.points.forEach((pt, i) => (i === 0 ? p.moveTo(pt.x, pt.y) : p.lineTo(pt.x, pt.y)));
    p.closePath();
    return p;
  }

  function renderTrackLayer(res) {
    const b = T.bounds;
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(b.w * res);
    layer.height = Math.ceil(b.h * res);
    const g = layer.getContext('2d');
    g.setTransform(res, 0, 0, res, -b.minX * res, -b.minY * res);

    const H = S.TRACK_HALF_WIDTH;
    const R = S.RUNOFF;
    const path = trackPath();
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // (Grass is drawn every frame in drawWorld, so the edges never show.)
    // Barrier (red/white tyre wall) and run-off grass
    g.strokeStyle = '#f2f2f2';
    g.lineWidth = 2 * (H + R) + 20;
    g.stroke(path);
    g.setLineDash([26, 26]);
    g.strokeStyle = '#d62828';
    g.stroke(path);
    g.setLineDash([]);
    g.strokeStyle = '#62ad52';
    g.lineWidth = 2 * (H + R);
    g.stroke(path);

    // Kerbs
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2 * H + 22;
    g.stroke(path);
    g.setLineDash([30, 30]);
    g.strokeStyle = '#e63946';
    g.stroke(path);
    g.setLineDash([]);

    // Asphalt
    g.strokeStyle = '#50545c';
    g.lineWidth = 2 * H;
    g.stroke(path);
    g.strokeStyle = 'rgba(0,0,0,0.08)';
    g.lineWidth = H;
    g.stroke(path);

    // Centre dashes
    g.setLineDash([40, 50]);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 4;
    g.stroke(path);
    g.setLineDash([]);

    // Direction chevrons painted on the road
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 8;
    for (let k = 1; k < 12; k++) {
      const p = T.points[Math.floor((k * T.n) / 12)];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      for (const off of [-48, 48]) {
        g.beginPath();
        g.moveTo(-16, off - 20);
        g.lineTo(8, off);
        g.lineTo(-16, off + 20);
        g.stroke();
      }
      g.restore();
    }

    // Chequered start/finish line
    const s0 = T.points[0];
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(s0.angle);
    const sq = 12;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < Math.ceil((2 * H) / sq); i++) {
        g.fillStyle = (i + row) % 2 === 0 ? '#fff' : '#111';
        g.fillRect(-sq + row * sq, -H + i * sq, sq, sq);
      }
    }
    g.restore();

    // Grid boxes
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 3;
    for (let slot = 0; slot < S.MAX_PLAYERS; slot++) {
      const gp = S.gridPosition(slot);
      g.save();
      g.translate(gp.x, gp.y);
      g.rotate(gp.angle);
      g.beginPath();
      g.moveTo(26, -16);
      g.lineTo(-26, -16);
      g.moveTo(26, 16);
      g.lineTo(-26, 16);
      g.moveTo(26, -16);
      g.lineTo(26, 16);
      g.stroke();
      g.restore();
    }

    // Grandstand beside the start straight (on the outside of the circuit)
    let cx = 0;
    let cy = 0;
    for (const p of T.points) { cx += p.x; cy += p.y; }
    cx /= T.n; cy /= T.n;
    const rnd = seededRandom(7);
    const gi = Math.floor(T.n * 0.05);
    const gp = T.points[gi];
    let nx = -gp.ty;
    let ny = gp.tx;
    if ((gp.x - cx) * nx + (gp.y - cy) * ny < 0) { nx = -nx; ny = -ny; }
    g.save();
    g.translate(gp.x + nx * (H + R + 75), gp.y + ny * (H + R + 75));
    g.rotate(Math.atan2(ny, nx) - Math.PI / 2);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(-250, -36, 520, 90);
    g.fillStyle = '#7d8590';
    g.fillRect(-260, -45, 520, 90);
    g.fillStyle = '#d0d4da';
    g.fillRect(-260, -45, 520, 12);
    const crowd = ['#ffb703', '#e63946', '#2a9df4', '#ffffff', '#8ac926', '#ff7aa2'];
    for (let i = 0; i < 160; i++) {
      g.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
      g.beginPath();
      g.arc(-250 + rnd() * 500, -25 + rnd() * 62, 5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // Trees, kept away from the track
    for (let i = 0; i < 420; i++) {
      const r = 20 + rnd() * 22;
      const x = b.minX + r + 10 + rnd() * (b.w - 2 * r - 20);
      const y = b.minY + r + 10 + rnd() * (b.h - 2 * r - 20);
      if (S.nearest(x, y).dist < H + R + 30 + r) continue;
      if (Math.hypot(x - (gp.x + nx * (H + R + 75)), y - (gp.y + ny * (H + R + 75))) < 300) continue;
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath();
      g.arc(x + 8, y + 10, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = rnd() < 0.5 ? '#2f6b2a' : '#2a6326';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath();
      g.arc(x - r * 0.3, y - r * 0.3, r * 0.55, 0, Math.PI * 2);
      g.fill();
    }
    return layer;
  }

  // ===========================================================================
  // Cars and effects
  // ===========================================================================
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawCar(c, car, color, label) {
    c.save();
    c.translate(car.x, car.y);
    c.rotate(car.angle);
    if (car.boosting) {
      const len = 22 + Math.random() * 14;
      const grad = c.createLinearGradient(-22, 0, -22 - len, 0);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.4, '#ffb703');
      grad.addColorStop(1, 'rgba(230,57,70,0)');
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(-21, -8);
      c.lineTo(-22 - len, 0);
      c.lineTo(-21, 8);
      c.fill();
    }
    c.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(c, -19, -8, 44, 22, 8);
    c.fill();
    c.fillStyle = '#15171c';
    for (const [wx, wy] of [[-17, -14], [-17, 9], [8, -14], [8, 9]]) c.fillRect(wx, wy, 11, 5);
    c.fillStyle = color;
    roundRect(c, -22, -11, 44, 22, 8);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillRect(-22, -2.5, 44, 5);
    c.fillStyle = '#1d2b3a';
    roundRect(c, 2, -8, 9, 16, 3);
    c.fill();
    roundRect(c, -15, -7, 6, 14, 2);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(-23, -11, 3, 22);
    c.fillStyle = '#fff6c2';
    c.fillRect(19, -9, 3, 5);
    c.fillRect(19, 4, 3, 5);
    c.restore();

    if (label) {
      c.font = 'bold 15px system-ui, sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.strokeText(label, car.x, car.y - 30);
      c.fillStyle = '#fff';
      c.fillText(label, car.x, car.y - 30);
    }
  }

  const particles = [];
  function emitParticles(car) {
    const back = { x: car.x - Math.cos(car.angle) * 24, y: car.y - Math.sin(car.angle) * 24 };
    if (car.boosting) {
      particles.push({ x: back.x, y: back.y, vx: -car.vx * 0.2 + (Math.random() - 0.5) * 60, vy: -car.vy * 0.2 + (Math.random() - 0.5) * 60,
        life: 0.35, max: 0.35, r: 6, color: '255,183,3' });
    }
    if (car.offTrack && car.speed > 120 && Math.random() < 0.6) {
      particles.push({ x: back.x, y: back.y, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 80,
        life: 0.5, max: 0.5, r: 8, color: '120,90,50' });
    }
    if (particles.length > 300) particles.splice(0, particles.length - 300);
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function drawParticles(c) {
    for (const p of particles) {
      const a = p.life / p.max;
      c.fillStyle = `rgba(${p.color},${(a * 0.7).toFixed(3)})`;
      c.beginPath();
      c.arc(p.x, p.y, p.r * (1.6 - a * 0.6), 0, Math.PI * 2);
      c.fill();
    }
  }

  // ===========================================================================
  // Drawing a frame
  // ===========================================================================
  function drawWorld(cars, focus) {
    const c = ctx;
    c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

    // Camera follows the player's car, looking slightly ahead.
    if (focus) {
      const tx = focus.x + focus.vx * 0.35;
      const ty = focus.y + focus.vy * 0.35;
      cam.x += (tx - cam.x) * 0.12;
      cam.y += (ty - cam.y) * 0.12;
    }

    const halfW = view.w / 2 / view.scale;
    const halfH = view.h / 2 / view.scale;
    c.save();
    c.translate(view.w / 2, view.h / 2);
    c.scale(view.scale, view.scale);
    c.translate(-cam.x, -cam.y);

    // Grass with mown stripes (world-aligned so they scroll with the camera)
    const gx0 = cam.x - halfW - 2;
    const gy0 = cam.y - halfH - 2;
    c.fillStyle = '#4b9a3e';
    c.fillRect(gx0, gy0, halfW * 2 + 4, halfH * 2 + 4);
    c.fillStyle = '#458f39';
    for (let y = Math.floor(gy0 / 240) * 240; y < gy0 + halfH * 2 + 4; y += 240) c.fillRect(gx0, y, halfW * 2 + 4, 120);

    // Only copy the visible part of the big track image.
    const b = T.bounds;
    const sx0 = Math.max(b.minX, cam.x - halfW - 2);
    const sy0 = Math.max(b.minY, cam.y - halfH - 2);
    const sx1 = Math.min(b.maxX, cam.x + halfW + 2);
    const sy1 = Math.min(b.maxY, cam.y + halfH + 2);
    if (sx1 > sx0 && sy1 > sy0) {
      c.drawImage(trackLayer,
        (sx0 - b.minX) * trackRes, (sy0 - b.minY) * trackRes, (sx1 - sx0) * trackRes, (sy1 - sy0) * trackRes,
        sx0, sy0, sx1 - sx0, sy1 - sy0);
    }

    drawParticles(c);
    for (const car of cars) drawCar(c, car.state, car.color, car.label);
    c.restore();

    drawMinimap(cars);
  }

  // Small map in the top-right corner
  let miniPath = null;
  let miniBox = null;
  function drawMinimap(cars) {
    const c = ctx;
    const w = Math.min(170, view.w * 0.2);
    const b = T.bounds;
    const s = w / b.w;
    const h = b.h * s;
    const x0 = view.w - w - 16;
    const y0 = 10;
    if (!miniPath || !miniBox || miniBox.w !== w) {
      miniPath = new Path2D();
      T.points.forEach((p, i) => {
        const px = (p.x - b.minX) * s;
        const py = (p.y - b.minY) * s;
        if (i === 0) miniPath.moveTo(px, py); else miniPath.lineTo(px, py);
      });
      miniPath.closePath();
      miniBox = { w, h };
    }
    c.save();
    c.translate(x0, y0);
    c.fillStyle = 'rgba(0,0,0,0.4)';
    roundRect(c, -6, -6, w + 12, h + 12, 10);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.stroke(miniPath);
    for (const car of cars) {
      c.fillStyle = car.color;
      c.strokeStyle = '#000';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc((car.state.x - b.minX) * s, (car.state.y - b.minY) * s, car.isMe ? 5.5 : 4.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  function drawCenterText(text, sub) {
    const c = ctx;
    c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 italic ${Math.round(Math.min(view.h * 0.3, 140))}px system-ui, sans-serif`;
    c.lineWidth = 10;
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.strokeText(text, view.w / 2, view.h * 0.4);
    c.fillStyle = text === 'GO!' ? '#8ac926' : '#ffb703';
    c.fillText(text, view.w / 2, view.h * 0.4);
    if (sub) {
      c.font = 'bold 20px system-ui, sans-serif';
      c.lineWidth = 5;
      c.strokeText(sub, view.w / 2, view.h * 0.4 + 80);
      c.fillStyle = '#fff';
      c.fillText(sub, view.w / 2, view.h * 0.4 + 80);
    }
    c.textBaseline = 'alphabetic';
  }

  // ===========================================================================
  // HUD helpers
  // ===========================================================================
  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
  }
  const hudCache = {};
  function setText(id, text) {
    if (hudCache[id] !== text) { hudCache[id] = text; $(id).textContent = text; }
  }
  function setBoostMeter(v, boosting) {
    btn.boost.style.setProperty('--boost', v.toFixed(3));
    btn.boost.classList.toggle('empty', v < 0.05 && !boosting);
  }

  function showScreen(id) {
    for (const s of ['menu', 'results']) $(s).classList.toggle('hidden', s !== id);
    const racing = id === null;
    $('hud').classList.toggle('hidden', !racing);
    $('controls').classList.toggle('hidden', !racing);
  }

  function goFullscreenLandscape() {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null))
        .catch(() => {});
    }
  }

  // ===========================================================================
  // Practice race (single player)
  // ===========================================================================
  let race = null;
  let lastWallBuzz = 0;

  function startPractice() {
    goFullscreenLandscape();
    const car = S.createCar(0);
    race = { car, phase: 'countdown', countdown: 3, time: 0, lapStart: 0, lapTimes: [], goFlash: 0, finishedAt: 0 };
    cam.x = car.x;
    cam.y = car.y;
    particles.length = 0;
    showScreen(null);
  }

  function step(dt) {
    if (!race) return;
    const car = race.car;
    if (race.phase === 'countdown') {
      race.countdown -= dt;
      if (race.countdown <= 0) { race.phase = 'racing'; race.goFlash = 0.8; }
      return;
    }
    race.goFlash = Math.max(0, race.goFlash - dt);
    const input = race.phase === 'racing' ? readInput() : { steer: 0, boost: false };
    if (race.phase === 'finished') car.speed *= 0.985; // coast to a stop
    const idx = S.stepCar(car, input, dt);
    if (car.hitWall && navigator.vibrate && performance.now() - lastWallBuzz > 400) {
      navigator.vibrate(12);
      lastWallBuzz = performance.now();
    }
    emitParticles(car);
    if (race.phase === 'racing') {
      race.time += dt;
      if (S.updateProgress(car, idx)) {
        race.lapTimes.push(race.time - race.lapStart);
        race.lapStart = race.time;
        if (car.lap >= S.LAPS) {
          race.phase = 'finished';
          race.finishedAt = performance.now();
        }
      }
    }
  }

  function showResults() {
    const best = Math.min(...race.lapTimes);
    $('results-body').innerHTML =
      `<div class="big-time">${formatTime(race.time)}</div>` +
      race.lapTimes.map((t, i) => `Lap ${i + 1}: ${formatTime(t)}${t === best ? ' ⭐' : ''}`).join('<br>');
    showScreen('results');
  }

  function render() {
    if (!race) {
      // Menu background: slowly pan around the track.
      const p = T.points[Math.floor((performance.now() / 40) % T.n)];
      cam.x += (p.x - cam.x) * 0.02;
      cam.y += (p.y - cam.y) * 0.02;
      drawWorld([], null);
      return;
    }
    const car = race.car;
    drawWorld([{ state: car, color: CAR_COLORS[0], isMe: true }], car);
    setText('hud-lap', `Lap ${Math.min(car.lap + 1, S.LAPS)}/${S.LAPS}`);
    setText('hud-time', formatTime(race.time));
    setBoostMeter(car.boost, car.boosting);
    if (race.phase === 'countdown') drawCenterText(String(Math.ceil(race.countdown)), 'Get ready!');
    else if (race.goFlash > 0) drawCenterText('GO!');
    else if (race.phase === 'finished') {
      drawCenterText('FINISH!');
      if (performance.now() - race.finishedAt > 1500 && $('results').classList.contains('hidden')) showResults();
    }
  }

  // ===========================================================================
  // Main loop: fixed-step physics, draw every animation frame
  // ===========================================================================
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const frameDt = Math.min(0.25, (now - last) / 1000);
    acc += frameDt;
    last = now;
    while (acc >= DT) {
      step(DT);
      acc -= DT;
    }
    updateParticles(Math.min(0.05, frameDt));
    render();
    requestAnimationFrame(frame);
  }

  // ===========================================================================
  // Buttons
  // ===========================================================================
  $('btn-practice').addEventListener('click', startPractice);
  $('btn-again').addEventListener('click', startPractice);
  $('btn-menu').addEventListener('click', () => { race = null; showScreen('menu'); });
  $('btn-quit').addEventListener('click', () => { race = null; showScreen('menu'); });

  resize();
  requestAnimationFrame(frame);

  // Exposed for automated testing in a headless browser.
  window.__lapDash = { get race() { return race; } };
})();
