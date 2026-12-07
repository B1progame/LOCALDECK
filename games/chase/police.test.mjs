// node games/chase/police.test.mjs
// Puts police cars on the real island, without graphics, and measures whether they find, catch and box in a driver.
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { createVehicle, turn } from './vehicle.js';
import { COLS, ROWS, GRID, BOUNDS, CELL, heightAt, layout, route, HEISTS, HIDEOUT, nearRoad } from './map.js';
import { think, dispatch, newBrain, createSight, streetSpot } from './police.js';

await RAPIER.init();
const L = layout();
const sight = createSight(L.buildings);

function island() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const positions = new Float32Array(COLS * ROWS * 3), index = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) positions.set([BOUNDS.x0 + c * CELL, GRID[r * COLS + c], BOUNDS.z0 + r * CELL], (r * COLS + c) * 3);
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) { const a = r * COLS + c; index.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1); }
  world.createCollider(RAPIER.ColliderDesc.trimesh(positions, new Uint32Array(index)), ground);
  for (const b of L.buildings) world.createCollider(RAPIER.ColliderDesc.cuboid(b.w / 2, b.h / 2 + 0.5, b.d / 2).setTranslation(b.x, b.y + b.h / 2, b.z), ground);
  return { world, ground };
}
function car(world, spot, options) {
  const vehicle = createVehicle(RAPIER, world, { x: spot.x, y: heightAt(spot.x, spot.z) + 0.8, z: spot.z, yaw: spot.yaw, ...options });
  return { vehicle, brain: newBrain(), x: spot.x, z: spot.z, yaw: spot.yaw, speed: 0, dead: false };
}
function read(unit) {
  const p = unit.vehicle.body.translation(), f = turn({ x: 0, y: 0, z: 1 }, unit.vehicle.body.rotation()), v = unit.vehicle.body.linvel();
  Object.assign(unit, { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(f.x, f.z), speed: v.x * f.x + v.y * f.y + v.z * f.z, vx: v.x, vz: v.z });
}
const feel = (world, ground) => (unit, angle, reach) => {
  const dir = { x: Math.sin(unit.yaw + angle), y: 0, z: Math.cos(unit.yaw + angle) };
  const hit = world.castRay(new RAPIER.Ray({ x: unit.x + dir.x * 2.4, y: unit.y + 0.15, z: unit.z + dir.z * 2.4 }, dir), reach, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  return hit ? hit.timeOfImpact : reach;
};

/** drive: where the player goes, as a list of places; they stop at the end. */
function chase({ places, speed, units = 3, stars = 3, seconds = 60, from = 130 }) {
  const { world, ground } = island();
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let path = [];
  for (let i = 1; i < places.length; i++) path.push(...route(places[i - 1].x, places[i - 1].z, places[i].x, places[i].z));
  const player = { x: path[0][0], z: path[0][1], i: 0, vx: 0, vz: 0, yaw: Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]) };
  const cops = [], taken = [];
  for (let i = 0; i < units; i++) {
    const spot = streetSpot(player.x, player.z, from * 0.7, from, random, s => taken.every(t => Math.hypot(t.x - s.x, t.z - s.z) > 12));
    taken.push(spot);
    cops.push(car(world, spot, { mass: 1650, power: 1.08, steady: true }));
  }
  const known = { x: player.x, z: player.z, vx: 0, vz: 0, age: 0 };
  let reached = null, closeTime = 0, caught = null, jams = 0, upside = 0, sunk = 0, nearest = 1e9;
  const dt = 1 / 60;
  let dispatchIn = 0;
  for (let tick = 0; tick < seconds * 60; tick++) {
    // the player follows the path at a steady speed, then stops
    let left = player.i >= path.length - 1 ? 0 : speed * dt;
    player.vx = player.vz = 0;
    while (left > 0 && player.i < path.length - 1) {
      const [tx, tz] = path[player.i + 1], d = Math.hypot(tx - player.x, tz - player.z);
      if (d <= left) { player.x = tx; player.z = tz; player.i++; left -= d; continue; }
      player.yaw = Math.atan2(tx - player.x, tz - player.z);
      player.x += (tx - player.x) / d * left; player.z += (tz - player.z) / d * left;
      player.vx = (tx - player.x) / (d - left || 1) * speed; player.vz = (tz - player.z) / (d - left || 1) * speed;
      left = 0;
    }
    for (const cop of cops) read(cop);
    const seen = cops.some(c => c.brain.sees);
    if (seen || tick < 240) Object.assign(known, { x: player.x, z: player.z, vx: player.vx, vz: player.vz, age: 0 }); else known.age += dt;
    const ctx = { player, known, stars, sight, feel: feel(world, ground), units: cops, random };
    dispatchIn -= dt;
    if (dispatchIn <= 0) { dispatch(cops, ctx); dispatchIn = 1; }
    for (const cop of cops) {
      // as in the game: a car on its roof far from the action gets back on its wheels
      if (cop.vehicle.state.upsideDown > 2.5) cop.vehicle.recover();
      cop.vehicle.step(think(cop, ctx, dt), dt);
    }
    world.step();
    const d = Math.min(...cops.map(c => Math.hypot(c.x - player.x, c.z - player.z)));
    nearest = Math.min(nearest, d);
    if (d < 15 && reached === null) reached = tick * dt;
    closeTime += d < 20 ? dt : 0;
    if (player.i >= path.length - 1 && caught === null && cops.filter(c => Math.hypot(c.x - player.x, c.z - player.z) < 9 && Math.abs(c.speed) < 3).length >= 1) caught = tick * dt;
    for (const cop of cops) { if (cop.vehicle.state.upsideDown > 1) upside++; if (cop.y < 0) sunk++; }
  }
  jams = cops.reduce((n, c) => n + c.brain.jams, 0);
  for (const cop of cops) cop.vehicle.remove();   // the same way the game takes cars away
  world.step();
  return { reached, closeShare: +(closeTime / seconds).toFixed(2), caught, jams, upside, sunk, nearest: +nearest.toFixed(1) };
}

const here = { x: HIDEOUT.x, z: HIDEOUT.z };
const at = id => HEISTS.find(h => h.id === id);
const results = {
  standing: chase({ places: [{ x: -120, z: -40 }, { x: -60, z: -40 }], speed: 20, seconds: 40 }),
  town: chase({ places: [here, at('bank'), at('jeweller'), at('depot')], speed: 17, seconds: 75 }),
  ring: chase({ places: [{ x: -452, z: -292 }, { x: 60, z: -402 }, { x: 502, z: 42 }], speed: 28, seconds: 55, units: 4 }),
  hill: chase({ places: [{ x: 0, z: 80 }, at('summit')], speed: 13, seconds: 70 }),
};
console.table(results);

assert.ok(results.standing.caught !== null && results.standing.caught < 32, 'police must reach and stop next to a standing car');
for (const [name, r] of Object.entries(results)) {
  assert.ok(r.reached !== null, `${name}: police never got close`);
  assert.equal(r.sunk, 0, `${name}: a police car drove into the sea`);
  assert.ok(r.upside < 120, `${name}: police cars keep rolling over`);
}
assert.ok(results.town.closeShare > 0.25, 'in town the police must stay with the player');
console.log('police ok');
