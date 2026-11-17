// Automated checks for the shared track and physics. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const S = require('../public/shared/track.js');

const T = S.track;
const DT = 1 / 60;

// Simple autopilot: aim at a point a little further along the track.
function botSteer(car) {
  const near = S.nearest(car.x, car.y);
  const p = T.points[(near.index + 10) % T.n];
  const want = Math.atan2(p.y - car.y, p.x - car.x);
  return Math.max(-1, Math.min(1, S.angleDiff(want, car.angle) * 2.5));
}

function driveRace(boost) {
  const car = S.createCar(0);
  let t = 0;
  let wallTicks = 0;
  const laps = [];
  let lapStart = 0;
  while (car.lap < S.LAPS && t < 300) {
    const idx = S.stepCar(car, { steer: botSteer(car), boost }, DT);
    if (car.hitWall) wallTicks++;
    if (S.updateProgress(car, idx)) { laps.push(t - lapStart); lapStart = t; }
    t += DT;
  }
  return { car, t, wallTicks, laps };
}

test('separate parts of the track never touch (so barriers make sense)', () => {
  const minGap = 2 * (S.TRACK_HALF_WIDTH + S.RUNOFF) + 20;
  const skip = Math.ceil(900 / S.SAMPLE_SPACING); // ignore nearby samples of the same bend
  let worst = Infinity;
  for (let i = 0; i < T.n; i++) {
    for (let j = i + skip; j < T.n; j++) {
      if (T.n - (j - i) < skip) continue;
      const d = Math.hypot(T.points[i].x - T.points[j].x, T.points[i].y - T.points[j].y);
      worst = Math.min(worst, d);
    }
  }
  console.log(`  track length ${Math.round(T.length)}, samples ${T.n}, closest separate sections ${Math.round(worst)} (need > ${minGap})`);
  assert.ok(worst > minGap);
});

test('all four grid slots start on the asphalt, apart from each other', () => {
  const cars = [0, 1, 2, 3].map((s) => S.createCar(s));
  for (const c of cars) assert.ok(S.nearest(c.x, c.y).dist < S.TRACK_HALF_WIDTH - S.CAR_RADIUS);
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
    assert.ok(Math.hypot(cars[a].x - cars[b].x, cars[a].y - cars[b].y) > 2 * S.CAR_RADIUS + 10);
  }
});

test('an autopilot car completes 3 laps without boost', () => {
  const r = driveRace(false);
  console.log(`  finished in ${r.t.toFixed(1)}s, laps ${r.laps.map((l) => l.toFixed(1)).join(' / ')}, wall contact ${(r.wallTicks / 60).toFixed(1)}s`);
  assert.strictEqual(r.car.lap, S.LAPS);
  assert.ok(r.wallTicks / 60 < 3, 'should rarely touch the barrier');
});

test('an autopilot car completes 3 laps holding boost', () => {
  const r = driveRace(true);
  console.log(`  finished in ${r.t.toFixed(1)}s with boost`);
  assert.strictEqual(r.car.lap, S.LAPS);
});

test('skipping checkpoints does not count a lap', () => {
  const car = S.createCar(0);
  // Jump straight to just before the finish line without passing checkpoints.
  const lapDone = S.updateProgress(car, T.n - 5) || S.updateProgress(car, 2);
  assert.strictEqual(lapDone, false);
  assert.strictEqual(car.lap, 0);
});

test('driving backwards over the finish line does not count a lap', () => {
  const car = S.createCar(0);
  let done = false;
  for (let i = car.idx; i > -T.n / 3; i--) done = S.updateProgress(car, (i + T.n) % T.n) || done;
  assert.strictEqual(done, false);
  assert.strictEqual(car.lap, 0);
});

test('race progress ranks a car further around the lap higher', () => {
  const a = S.createCar(0);
  const b = S.createCar(1);
  for (let i = a.idx; i < T.checkpoints[2] + 10; i++) S.updateProgress(a, i);
  assert.ok(S.raceProgress(a) > S.raceProgress(b));
});
