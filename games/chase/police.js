// The police: who does what, where they drive and how. No graphics in here, so it can be tested without a browser.
//
// A dispatcher hands out jobs: one car stays on your bumper and spins you out, one comes alongside, one overtakes
// to brake in front, and the rest take other streets to meet you further on. Without sight of you they search.
import { EDGES, NODES, route, onNetwork } from './map.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Can one point see the other, or is a building in the way? */
export function createSight(buildings) {
  const boxes = buildings.filter(b => b.h > 2.5).map(b => [b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2]);
  return (ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    for (const [x0, z0, x1, z1] of boxes) {
      let from = 0, to = 1;
      for (const [start, delta, low, high] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) {
        if (Math.abs(delta) < 1e-9) { if (start < low || start > high) { from = 2; break; } continue; }
        const a = (low - start) / delta, b = (high - start) / delta;
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
      }
      if (from <= to) return false;
    }
    return true;
  };
}

/** Where someone driving like this will probably be after `distance` metres of road. */
export function ahead(x, z, vx, vz, distance) {
  let { edge, i } = onNetwork(x, z);
  const heading = Math.atan2(vx, vz);
  const direction = (e, k, step) => { const a = e.points[k], b = e.points[clamp(k + step, 0, e.points.length - 1)]; return Math.atan2(b[0] - a[0], b[1] - a[1]); };
  let step = Math.abs(angleDiff(direction(edge, i, 1), heading)) < Math.PI / 2 ? 1 : -1;
  for (let travelled = 0; travelled < distance; travelled += 5) {
    const next = i + step;
    if (next >= 0 && next < edge.points.length) { i = next; continue; }
    // at a crossing, most likely straight on
    const node = step > 0 ? edge.b : edge.a, [px, pz] = edge.points[clamp(i - step, 0, edge.points.length - 1)];
    const going = Math.atan2(node.x - px, node.z - pz);
    let best = null, turn = 9;
    for (const link of node.links) {
      if (link.edge === edge) continue;
      const start = link.forward ? 0 : link.edge.points.length - 1, s = link.forward ? 1 : -1;
      const t = Math.abs(angleDiff(direction(link.edge, start, s), going));
      if (t < turn) { turn = t; best = { edge: link.edge, i: start, step: s }; }
    }
    if (!best) break;
    ({ edge, i, step } = best);
  }
  const [px, pz] = edge.points[i];
  return { x: px, z: pz, yaw: direction(edge, i, step === 1 ? 1 : -1) + (step === 1 ? 0 : 0) };
}

/** A random spot on a street between two distances from a point. */
export function streetSpot(x, z, from, to, random = Math.random, prefer) {
  let fallback = null;
  for (let tries = 0; tries < 600; tries++) {
    const edge = EDGES[Math.floor(random() * EDGES.length)], i = 1 + Math.floor(random() * (edge.points.length - 2));
    const [px, pz] = edge.points[i], d = Math.hypot(px - x, pz - z);
    if (d < from || d > to || edge.dirt) continue;
    const [nx, nz] = edge.points[i + 1], spot = { x: px, z: pz, yaw: Math.atan2(nx - px, nz - pz), edge, i, width: edge.width };
    if (!prefer || prefer(spot)) return spot;
    fallback = spot;
  }
  if (fallback) return fallback;
  // nothing in that ring: the crossing that comes closest to it and is still free
  const nodes = [...NODES].sort((a, b) => Math.abs(Math.hypot(a.x - x, a.z - z) - from) - Math.abs(Math.hypot(b.x - x, b.z - z) - from));
  const at = node => {
    const link = node.links.find(l => !l.edge.dirt) ?? node.links[0];
    return { x: node.x, z: node.z, yaw: Math.atan2(link.to.x - node.x, link.to.z - node.z), edge: link.edge, i: link.forward ? 0 : link.edge.points.length - 1, width: link.edge.width };
  };
  return at(nodes.find(node => !prefer || prefer(at(node))) ?? nodes[0]);
}

export const newBrain = () => ({ role: 'chase', path: null, index: 0, replan: 0, stuck: 0, reverse: 0, reverseSteer: 0, goal: null, jams: 0, sees: false, look: 0, side: 1, parked: false });

/** Hands out the jobs, nearest car first. */
export function dispatch(units, ctx) {
  const active = units.filter(u => !u.dead && !u.brain.parked).sort((a, b) => Math.hypot(a.x - ctx.player.x, a.z - ctx.player.z) - Math.hypot(b.x - ctx.player.x, b.z - ctx.player.z));
  const jobs = ['chase', 'flank', 'cut', 'front', 'cut', 'chase', 'flank'];
  active.forEach((unit, i) => {
    const job = ctx.stars < 2 && i > 0 ? 'flank' : jobs[i % jobs.length];
    if (unit.brain.role !== job) { unit.brain.role = job; unit.brain.replan = 0; unit.brain.goal = null; }
    unit.brain.side = i % 2 ? -1 : 1;
  });
}

/** A route runs down the middle of the streets with sharp corners. A driver rounds them and keeps a bit to the right. */
export function drivingLine(points) {
  if (points.length < 3) return points;
  let line = points.map(p => [p[0], p[1]]);
  for (let round = 0; round < 3; round++) {
    line = line.map((p, i) => i === 0 || i === line.length - 1 ? p : [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4]);
  }
  return line.map(([x, z], i) => {
    if (i === 0 || i >= line.length - 2) return [x, z];
    const [ax, az] = line[i - 1], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az) || 1;
    return [x - (bz - az) / l * 0, z + (bx - ax) / l * 0];
  });
}

/** Follows a list of points; returns where to steer to and how fast the bends ahead allow. */
export function follow(brain, unit, speed, top) {
  const path = brain.path;
  let best = brain.index, distance = 1e9;
  for (let k = brain.index; k < Math.min(path.length, brain.index + 12); k++) {
    const d = Math.hypot(path[k][0] - unit.x, path[k][1] - unit.z);
    if (d < distance) { distance = d; best = k; }
  }
  brain.index = best;
  const look = 7 + speed * 0.42;
  let aim = path[path.length - 1], walked = 0;
  for (let k = best + 1; k < path.length; k++) {
    walked = Math.hypot(path[k][0] - unit.x, path[k][1] - unit.z);
    if (walked >= look) { aim = path[k]; break; }
  }
  // slow down in time for the bends
  let allowed = top, along = 0;
  for (let k = best + 1; k < path.length - 1 && along < 90; k++) {
    const [ax, az] = path[k - 1], [bx, bz] = path[k];
    const two = path[Math.min(path.length - 1, k + 2)];
    along += Math.hypot(bx - ax, bz - az);
    const bend = Math.abs(angleDiff(Math.atan2(two[0] - bx, two[1] - bz), Math.atan2(bx - ax, bz - az)));
    if (bend < 0.12) continue;
    const radius = 11 / bend, corner = Math.sqrt(8 * Math.max(5, radius));
    allowed = Math.min(allowed, Math.sqrt(corner * corner + 2 * 7 * Math.max(0, along - 8)));
  }
  return { aim, allowed, left: distance };
}

/**
 * One car's decision for this moment.
 * unit: { x, z, yaw, speed (forward), brain, dead }   ctx: { player, known, stars, sight(), feel(unit, angle, reach), units }
 */
export function think(unit, ctx, dt) {
  const brain = unit.brain, { player, known } = ctx;
  const still = { throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false };
  if (unit.dead) return { ...still, handbrake: false, brake: 0.15 };
  const dx = player.x - unit.x, dz = player.z - unit.z, distance = Math.hypot(dx, dz);
  if (brain.parked) { if (distance < 18) brain.parked = false; return still; }

  brain.look -= dt;
  if (brain.look <= 0) {
    brain.look = 0.25;
    brain.sees = distance < 140 && ctx.sight(unit.x, unit.z, player.x, player.z);
  }
  const speed = unit.speed, theirs = Math.hypot(player.vx, player.vz);
  const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw), rx = -fz, rz = fx;   // r: to the player's right
  const searching = known.age > 3.5;
  const top = (27 + ctx.stars * 5) * (distance > 90 ? 1.25 : 1);
  if (brain.blocked > 0) brain.blocked -= dt;
  const direct = !searching && brain.sees && !(brain.blocked > 0) && distance < (brain.role === 'cut' ? 38 : 55);
  let aimX, aimZ, wanted = top;

  if (direct) {
    brain.path = null;
    const lead = clamp(distance / 34, 0, 1);
    aimX = player.x + player.vx * lead * 0.8; aimZ = player.z + player.vz * lead * 0.8;
    const alongside = -dx * rx + -dz * rz, behind = -(-dx * fx + -dz * fz);   // where this car is, seen from the player
    if (theirs < 7 && distance < 22) {
      // box in: each takes a side and stops there
      const spot = brain.role === 'front' ? [fx * 5.4, fz * 5.4] : brain.role === 'chase' ? [-fx * 5.2, -fz * 5.2] : [rx * brain.side * 3.1, rz * brain.side * 3.1];
      aimX = player.x + spot[0]; aimZ = player.z + spot[1];
      wanted = Math.min(11, Math.hypot(aimX - unit.x, aimZ - unit.z) * 1.4);
    } else if (brain.role === 'flank') {
      aimX += rx * brain.side * 3.6 + fx * 3; aimZ += rz * brain.side * 3.6 + fz * 3;
      if (distance < 14) wanted = theirs + 6;
    } else if (brain.role === 'front') {
      aimX += fx * 13 + rx * brain.side * (behind > -4 ? 3.4 : 0); aimZ += fz * 13 + rz * brain.side * (behind > -4 ? 3.4 : 0);
      if (behind < -6 && distance < 30) { aimX = unit.x + fx * 20 + (player.x - unit.x) * 0.15; aimZ = unit.z + fz * 20 + (player.z - unit.z) * 0.15; wanted = theirs * 0.72; }
      else wanted = theirs + 12;
    } else if (ctx.stars >= 2 && Math.abs(alongside) < 4.5 && behind > -1 && behind < 5 && theirs > 11) {
      // the spin: nudge the rear corner sideways
      aimX = player.x - fx * 1.7 - rx * Math.sign(alongside) * 1.5; aimZ = player.z - fz * 1.7 - rz * Math.sign(alongside) * 1.5;
      wanted = theirs + 4;
    } else if (distance < 10) wanted = theirs + (ctx.stars >= 3 ? 9 : 3);
  } else {
    brain.replan -= dt;
    if (searching) {
      if (!brain.goal || Math.hypot(brain.goal.x - unit.x, brain.goal.z - unit.z) < 18) {
        const near = NODES.filter(n => Math.hypot(n.x - known.x, n.z - known.z) < 70 + known.age * 9);
        const pick = near.length ? near[Math.floor(ctx.random() * near.length)] : NODES[Math.floor(ctx.random() * NODES.length)];
        brain.goal = { x: pick.x, z: pick.z };
        brain.replan = 0;
      }
      wanted = Math.min(top, 19 + ctx.stars * 2);
    } else if (brain.role === 'cut' && distance > 38) {
      if (brain.replan <= 0) brain.goal = ahead(known.x, known.z, known.vx, known.vz, 40 + theirs * 4);
      // already there: wait and then drive at them
      if (Math.hypot(brain.goal.x - unit.x, brain.goal.z - unit.z) < 16) brain.goal = { x: known.x, z: known.z };
    } else brain.goal = { x: known.x + known.vx * 0.8, z: known.z + known.vz * 0.8 };
    if (brain.replan <= 0 || !brain.path) {
      brain.replan = 1 + ctx.random() * 0.5;
      brain.path = drivingLine(route(unit.x, unit.z, brain.goal.x, brain.goal.z));
      brain.index = 0;
    }
    const lane = follow(brain, unit, Math.max(0, speed), wanted);
    [aimX, aimZ] = lane.aim;
    wanted = lane.allowed;
  }

  // they want to arrest, not to kill: brake in time when you are standing
  if (theirs < 7 && distance < 90) wanted = Math.min(wanted, 3 + Math.sqrt(2 * 6 * Math.max(0, distance - 8)));

  let error = angleDiff(Math.atan2(aimX - unit.x, aimZ - unit.z), unit.yaw);
  let steer = clamp(-error * 2.1, -1, 1);
  // feel for walls, and go round the car in front
  const reach = 6 + Math.max(0, speed) * 0.45;
  if (direct || speed > 4) {
    const left = ctx.feel(unit, 0.4, reach), right = ctx.feel(unit, -0.4, reach), middle = ctx.feel(unit, 0, reach * 1.2);
    if (left < reach || right < reach) steer = clamp(steer + (left < right ? 1 : -1) * (1 - Math.min(left, right) / reach) * 1.6, -1, 1);
    if (middle < reach * 0.7) { wanted = Math.min(wanted, 6 + middle * 0.9); if (Math.abs(steer) < 0.4) steer = left > right ? -1 : 1; }
  }
  for (const other of ctx.units) {
    if (other === unit) continue;
    const ox = other.x - unit.x, oz = other.z - unit.z, front = ox * Math.sin(unit.yaw) + oz * Math.cos(unit.yaw), across = ox * Math.cos(unit.yaw) - oz * Math.sin(unit.yaw);
    if (front > 0 && front < 11 && Math.abs(across) < 2.6) { steer = clamp(steer + (across > 0 ? 0.55 : -0.55), -1, 1); if (front < 7) wanted = Math.min(wanted, Math.max(4, other.speed + front - 4)); }
  }

  if (brain.reverse > 0) {
    brain.reverse -= dt;
    return { throttle: 0, brake: speed < 1.5 ? 1 : 0.9, steer: brain.reverseSteer, handbrake: false, boost: false };
  }
  brain.stuck = Math.abs(speed) < 1.4 && wanted > 3 && distance > 9 ? brain.stuck + dt : Math.max(0, brain.stuck - dt * 2);
  // turning on the spot is quicker backwards than a wide circle
  if (brain.stuck > 1.3 || (Math.abs(error) > 2.3 && Math.abs(speed) < 6 && !direct)) {
    // after being stuck, go back to the streets for a moment instead of driving into the same wall again
    if (brain.stuck > 1.3) { brain.blocked = 3.5; brain.replan = 0; }
    brain.reverse = brain.stuck > 1.3 ? 1.35 : 0.9; brain.reverseSteer = error > 0 ? 1 : -1; brain.stuck = 0; brain.jams++;
  }

  if (Math.abs(error) > 0.9) wanted = Math.min(wanted, 12);
  // a driver does not yank the wheel at full speed
  const calm = clamp(1.25 - Math.max(0, speed - 14) / 34, 0.4, 1);
  steer = clamp(steer, -calm, calm);
  let throttle = 0, brake = 0;
  if (speed < wanted - 1) throttle = 1;
  else if (speed < wanted + 1) throttle = 0.3;
  else if (speed > wanted + 3 && speed > 2) brake = clamp((speed - wanted) / 12, 0.25, 1);
  return { throttle, brake, steer, handbrake: Math.abs(error) > 1.3 && speed > 11 && speed < 24, boost: distance > 70 && Math.abs(steer) < 0.2 && ctx.stars >= 3 };
}
