/*
 * Lap Dash — shared track + car physics.
 *
 * This one file is used by BOTH the browser (as window.RaceShared) and the
 * Node.js server (via require). Keeping the rules in one place means the
 * server can check the same track, walls and checkpoints the players see.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------------
  // Race settings
  // ---------------------------------------------------------------------------
  const LAPS = 3;
  const MAX_PLAYERS = 4;
  const TRACK_HALF_WIDTH = 95; // half the asphalt width (world units)
  const RUNOFF = 70; // grass between the kerb and the barrier
  const CAR_RADIUS = 14;
  const SAMPLE_SPACING = 12; // distance between centre-line samples

  // Car handling. Tuned to be forgiving on a phone: automatic acceleration,
  // no brake needed, and the barrier gently steers you back along the track.
  const CAR = {
    maxSpeed: 540,
    boostSpeed: 820,
    offTrackSpeed: 300,
    accel: 420,
    boostAccel: 900,
    decel: 650,
    turnRate: 3.0, // radians per second at full steer
    grip: 7, // higher = less drift
    boostDrain: 0.5, // full meter lasts 2 seconds
    boostRecharge: 0.1, // refills in 10 seconds
  };

  // Centre-line control points of the circuit (driven in this order).
  // A smooth curve is drawn through them.
  const CONTROL_POINTS = [
    [700, 1700], [1500, 1730], [2300, 1690], [2820, 1500], [2980, 1090],
    [2780, 720], [2380, 660], [2080, 900], [1720, 1130], [1360, 1010],
    [1260, 660], [1520, 360], [1230, 140], [800, 230], [450, 450],
    [300, 860], [350, 1330],
  ];

  // ---------------------------------------------------------------------------
  // Build the track geometry
  // ---------------------------------------------------------------------------
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function buildTrack() {
    const cp = CONTROL_POINTS;
    const n = cp.length;
    const dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = cp[(i - 1 + n) % n];
      const p1 = cp[i];
      const p2 = cp[(i + 1) % n];
      const p3 = cp[(i + 2) % n];
      for (let s = 0; s < 60; s++) {
        const t = s / 60;
        dense.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
      }
    }

    // Resample so points are evenly spaced.
    const pts = [{ x: dense[0].x, y: dense[0].y }];
    let need = SAMPLE_SPACING;
    for (let i = 0; i < dense.length; i++) {
      const a = dense[i];
      const b = dense[(i + 1) % dense.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let used = 0;
      while (len - used >= need) {
        used += need;
        const t = used / len;
        pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        need = SAMPLE_SPACING;
      }
      need -= len - used;
    }
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - pts[0].x, last.y - pts[0].y) < SAMPLE_SPACING * 0.5) pts.pop();

    const N = pts.length;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      const prev = pts[(i - 1 + N) % N];
      const next = pts[(i + 1) % N];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      pts[i].tx = dx / len; // direction of travel
      pts[i].ty = dy / len;
      pts[i].angle = Math.atan2(dy, dx);
      minX = Math.min(minX, pts[i].x); minY = Math.min(minY, pts[i].y);
      maxX = Math.max(maxX, pts[i].x); maxY = Math.max(maxY, pts[i].y);
    }

    const pad = TRACK_HALF_WIDTH + RUNOFF + 260;
    const checkpoints = [0, Math.floor(N / 4), Math.floor(N / 2), Math.floor((3 * N) / 4)];
    return {
      points: pts,
      n: N,
      length: N * SAMPLE_SPACING,
      checkpoints, // index 0 is the start/finish line
      bounds: { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad,
        w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad },
    };
  }

  const track = buildTrack();

  // ---------------------------------------------------------------------------
  // Geometry helpers
  // ---------------------------------------------------------------------------
  // Closest point on the centre line to (x, y).
  function nearest(x, y) {
    const pts = track.points;
    const N = track.n;
    let best = Infinity;
    let bi = 0;
    for (let i = 0; i < N; i++) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    // Refine on the two neighbouring segments for a smooth wall.
    let res = { index: bi, dist: Math.sqrt(best), cx: pts[bi].x, cy: pts[bi].y };
    for (const [ia, ib] of [[(bi - 1 + N) % N, bi], [bi, (bi + 1) % N]]) {
      const a = pts[ia];
      const b = pts[ib];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const l2 = abx * abx + aby * aby || 1;
      let t = ((x - a.x) * abx + (y - a.y) * aby) / l2;
      t = Math.max(0, Math.min(1, t));
      const qx = a.x + abx * t;
      const qy = a.y + aby * t;
      const d = Math.hypot(x - qx, y - qy);
      if (d < res.dist) res = { index: bi, dist: d, cx: qx, cy: qy };
    }
    return res;
  }

  function angleDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  // Starting grid: two rows of two, just after the start line.
  function gridPosition(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const idx = row === 0 ? 9 : 3;
    const p = track.points[idx];
    const nx = -p.ty;
    const ny = p.tx;
    return { x: p.x + nx * side * 42, y: p.y + ny * side * 42, angle: p.angle, index: idx };
  }

  function createCar(slot) {
    const g = gridPosition(slot || 0);
    return {
      x: g.x, y: g.y, angle: g.angle,
      vx: 0, vy: 0, speed: 0,
      boost: 0.5, boosting: false,
      offTrack: false, hitWall: false,
      idx: g.index, lap: 0, cp: 0,
    };
  }

  // ---------------------------------------------------------------------------
  // Car physics (one fixed time step)
  // input = { steer: -1..1, boost: true/false }
  // ---------------------------------------------------------------------------
  function stepCar(car, input, dt) {
    const steer = Math.max(-1, Math.min(1, Number(input.steer) || 0));

    car.boosting = !!input.boost && car.boost > 0.02;
    if (car.boosting) car.boost = Math.max(0, car.boost - CAR.boostDrain * dt);
    else car.boost = Math.min(1, car.boost + CAR.boostRecharge * dt);

    let target = car.offTrack ? CAR.offTrackSpeed : CAR.maxSpeed;
    if (car.boosting) target = car.offTrack ? CAR.maxSpeed * 0.8 : CAR.boostSpeed;
    if (car.speed < target) car.speed = Math.min(target, car.speed + (car.boosting ? CAR.boostAccel : CAR.accel) * dt);
    else car.speed = Math.max(target, car.speed - CAR.decel * dt);

    car.angle += steer * CAR.turnRate * Math.min(1, car.speed / 200) * dt;
    car.angle = angleDiff(car.angle, 0); // keep within -PI..PI

    const g = Math.min(1, CAR.grip * dt);
    car.vx += (Math.cos(car.angle) * car.speed - car.vx) * g;
    car.vy += (Math.sin(car.angle) * car.speed - car.vy) * g;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Barrier: keep the car inside and nudge it back along the track.
    const near = nearest(car.x, car.y);
    const limit = TRACK_HALF_WIDTH + RUNOFF - CAR_RADIUS;
    car.hitWall = false;
    if (near.dist > limit) {
      const nx = (car.x - near.cx) / near.dist;
      const ny = (car.y - near.cy) / near.dist;
      car.x = near.cx + nx * limit;
      car.y = near.cy + ny * limit;
      const vn = car.vx * nx + car.vy * ny;
      if (vn > 0) { car.vx -= nx * vn; car.vy -= ny * vn; }
      car.speed *= 0.97;
      const ta = track.points[near.index].angle;
      const aim = Math.cos(car.angle - ta) >= 0 ? ta : ta + Math.PI;
      car.angle += angleDiff(aim, car.angle) * 0.12;
      car.hitWall = true;
    }
    car.offTrack = near.dist > TRACK_HALF_WIDTH + 4;
    return near.index;
  }

  // ---------------------------------------------------------------------------
  // Laps and checkpoints
  // A lap only counts if the car passes checkpoints 1, 2, 3 in order and then
  // crosses the finish line going forwards. This stops shortcuts and reversing.
  // Returns true when a lap was just completed.
  // ---------------------------------------------------------------------------
  function updateProgress(car, newIdx) {
    const N = track.n;
    const prev = car.idx;
    let delta = newIdx - prev;
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    car.idx = newIdx;
    if (delta <= 0) return false;

    const target = car.cp < 3 ? track.checkpoints[car.cp + 1] : 0;
    const ahead = (target - prev + N) % N; // distance from prev to the target, going forwards
    if (ahead > 0 && ahead <= delta) {
      if (car.cp < 3) {
        car.cp += 1;
      } else {
        car.lap += 1;
        car.cp = 0;
        return true;
      }
    }
    return false;
  }

  // A single number for ranking cars in the race (bigger = further ahead).
  function raceProgress(car) {
    const N = track.n;
    const cps = track.checkpoints;
    const start = cps[car.cp];
    const end = car.cp < 3 ? cps[car.cp + 1] : N;
    let idx = car.idx;
    if (idx < start || idx > end) {
      // Outside its current section (e.g. reversing): clamp to the nearer end.
      const toStart = Math.min((start - idx + N) % N, (idx - start + N) % N);
      const toEnd = Math.min((end - idx + N) % N, (idx - end + N) % N);
      idx = toStart <= toEnd ? start : end;
    }
    return car.lap * N + idx;
  }

  const Shared = {
    LAPS, MAX_PLAYERS, TRACK_HALF_WIDTH, RUNOFF, CAR_RADIUS, CAR, SAMPLE_SPACING,
    track, nearest, angleDiff, gridPosition, createCar, stepCar, updateProgress, raceProgress,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Shared;
  else root.RaceShared = Shared;
})(typeof window !== 'undefined' ? window : globalThis);
