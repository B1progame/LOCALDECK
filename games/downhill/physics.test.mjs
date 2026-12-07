// node games/downhill/physics.test.mjs : checks the riding physics and that every trail can be ridden to the end.
import assert from 'node:assert/strict';
import { TRACKS, makeTerrain, SURFACES } from './tracks.js';
import { createRider, stepRider, G } from './physics.js';
import { clamp, angleDiff } from '../shared/util.js';

const DT = 1 / 60;
const none = { steer: 0, pedal: 0, brake: 0, front: 0, lean: 0, hop: false, trick: false, sprint: false };
const flat = (grade = 0) => ({
  trailX: () => 0, height: (x, z) => -z * grade, surface: () => SURFACES.dirt, logs: [],
});
function ride(terrain, rider, seconds, input) {
  const events = [];
  for (let t = 0; t < seconds; t += DT) events.push(...stepRider(rider, { ...none, ...(typeof input === 'function' ? input(t, rider) : input) }, terrain, DT));
  return events;
}

let world = flat(), r = createRider(world, 0);
ride(world, r, 2, {});
assert.ok(!r.crashed && Math.abs(r.pitch) < 0.03 && r.front && r.rear, `rests level (pitch ${r.pitch})`);
ride(world, r, 6, { pedal: 1 });
const cruising = r.speed * 3.6;
assert.ok(cruising > 25 && cruising < 70, `pedalling speed ${cruising}`);
let before = r.speed;
ride(world, r, 1, { brake: 1 });
assert.ok(before - r.speed > 3.5 && !r.crashed, `brakes ${before - r.speed}`);

world = flat(0.2); r = createRider(world, 0);
ride(world, r, 30, {});
const terminal = r.speed * 3.6;
assert.ok(terminal > 50 && terminal < 80 && !r.crashed, `rolls down a 20% slope at ${terminal}`);

world = flat(); r = createRider(world, 0); ride(world, r, 3, { pedal: 1 });
let events = ride(world, r, 2.2, { pedal: 0.4, lean: -1 });
const lifted = r.wheelie;
events.push(...ride(world, r, 1, {}));
assert.ok(events.some(e => e.type === 'wheelie') && !r.crashed, `manual (held ${lifted.toFixed(2)} s, crashed ${r.crashed})`);

r = createRider(world, 0); ride(world, r, 5, { pedal: 1 });
ride(world, r, 1.2, { front: 1, lean: 1 });
assert.ok(r.crashed, 'a hard front brake with the weight forward throws you over the bars');
r = createRider(world, 0); ride(world, r, 5, { pedal: 1 });
ride(world, r, 1.5, { front: 1, lean: -1 });
assert.ok(!r.crashed, 'with the weight back the front brake is safe');

r = createRider(world, 0); ride(world, r, 3, { pedal: 1 });
const y0 = r.y; let top = r.y;
events = ride(world, r, 0.3, { hop: true });
events.push(...ride(world, r, 1.2, (t, s) => { top = Math.max(top, s.y); return {}; }));
assert.ok(top - y0 > 0.35 && !r.crashed && events.some(e => e.type === 'land'), `bunny hop ${(top - y0).toFixed(2)} m`);

// a bot rides every trail: steer towards the trail ahead, brake before it gets too fast, hop the logs
for (const track of TRACKS) {
  const terrain = makeTerrain(track);
  let rider = createRider(terrain), time = 0, crashes = 0, air = 0, longest = 0, fastest = 0;
  const reasons = [];
  while (rider.z < track.length && time < 400) {
    const look = 4 + rider.speed * 0.45;
    const aim = Math.atan2(terrain.trailX(rider.z + look) - rider.x, look);
    const steer = clamp(-angleDiff(aim, rider.yaw) * 2.6, -1, 1);
    const bend = Math.abs(terrain.trailX(rider.z + 24) - 2 * terrain.trailX(rider.z + 14) + terrain.trailX(rider.z + 4));
    const limit = Math.max(8, 18 - bend * 2.2);
    const log = terrain.logs.find(l => l.z - rider.z > 0 && l.z - rider.z < 1.4 + rider.speed * 0.3);
    const events = stepRider(rider, { ...none, steer, pedal: rider.speed < limit ? 1 : 0, brake: rider.speed > limit + 1 ? 0.7 : 0, hop: Boolean(log) && log.z - rider.z > 0.75 + rider.speed * 0.12 }, terrain, DT);
    time += DT;
    fastest = Math.max(fastest, rider.speed);
    for (const e of events) {
      if (e.type === 'land') { air += e.air; longest = Math.max(longest, e.air); }
      if (e.type === 'crash') {
        crashes++; reasons.push(`${e.reason}@${Math.round(rider.z)}`);
        const next = createRider(terrain, Math.max(-2, rider.z + 5)); next.speed = 6; rider = next;
      }
    }
    assert.ok(Number.isFinite(rider.y + rider.x + rider.pitch), `${track.id}: numbers stay finite at ${rider.z}`);
  }
  console.log(`${track.id.padEnd(8)} ${time.toFixed(1)} s, top ${(fastest * 3.6).toFixed(0)} km/h, air ${air.toFixed(1)} s (longest ${longest.toFixed(2)}), crashes ${crashes} ${reasons.join(' ')}`);
  assert.ok(rider.z >= track.length, `${track.id}: reaches the finish`);
  // the hardest trails may throw the simple test rider off more often
  assert.ok(crashes <= (track.level > 4 ? 10 : 3), `${track.id}: rideable`);
}
console.log('physics ok', G);
