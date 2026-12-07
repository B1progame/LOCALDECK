// The other drivers. Each one drives a line in the right hand lane, rounds the corners as curves, slows for them,
// waits at red lights, keeps its distance and only gives up when it has been hit. No graphics in here.
import { NODES } from './map.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Crossings with traffic lights: the town grids, where three or more streets meet. */
export const SIGNALS = NODES.filter(n => n.signal && n.links.length >= 3);

/** 'green' | 'yellow' | 'red' for someone coming along the x axis (0) or the z axis (1). */
export function light(node, axis, time) {
  const t = (time + SIGNALS.indexOf(node) * 3.7) % 22;
  const own = axis === 0 ? t : (t + 11) % 22;
  return own < 8 ? 'green' : own < 10 ? 'yellow' : 'red';
}

/** The right hand lane of a street, in the direction of travel. */
function lane(edge, forward, share) {
  const points = forward ? edge.points : [...edge.points].reverse();
  const off = edge.width * share;
  return points.map(([x, z], i) => {
    const [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    return [x - (bz - az) / l * off, z + (bx - ax) / l * off];
  });
}

/** Cuts `metres` off the start of a line. */
function trim(points, metres) {
  let k = 0, walked = 0;
  while (k < points.length - 2) {
    walked += Math.hypot(points[k + 1][0] - points[k][0], points[k + 1][1] - points[k][1]);
    k++;
    if (walked >= metres) break;
  }
  return points.slice(k);
}

/** A rounded corner from the end of one lane to the start of the next. */
function corner(a0, a1, b0, b1) {
  const dax = a1[0] - a0[0], daz = a1[1] - a0[1], dbx = b1[0] - b0[0], dbz = b1[1] - b0[1];
  const cross = dax * dbz - daz * dbx;
  let cx = (a1[0] + b0[0]) / 2, cz = (a1[1] + b0[1]) / 2;
  if (Math.abs(cross) > 0.2 * Math.hypot(dax, daz) * Math.hypot(dbx, dbz)) {
    const t = ((b0[0] - a1[0]) * dbz - (b0[1] - a1[1]) * dbx) / cross;
    const x = a1[0] + dax * t, z = a1[1] + daz * t;
    if (Math.hypot(x - cx, z - cz) < 30) { cx = x; cz = z; }
  }
  const out = [];
  for (let k = 1; k < 8; k++) {
    const t = k / 8, u = 1 - t;
    out.push([u * u * a1[0] + 2 * u * t * cx + t * t * b0[0], u * u * a1[1] + 2 * u * t * cz + t * t * b0[1]]);
  }
  return out;
}

/** A new route for a driver starting on this street. */
export function startRoute(driver, edge, index, forward, random = Math.random) {
  driver.share = edge.width >= 15 ? (random() < 0.5 ? 0.13 : 0.34) : 0.23;
  const full = lane(edge, forward, driver.share);
  const from = clamp(forward ? index : edge.points.length - 1 - index, 0, full.length - 2);
  Object.assign(driver, { path: full.slice(from), i: 0, edge, forward, stops: [], waiting: 0, ignore: 0 });
  return driver;
}

function extend(driver, random) {
  const node = driver.forward ? driver.edge.b : driver.edge.a;
  let options = node.links.filter(l => l.edge !== driver.edge && !l.edge.dirt);
  const back = !options.length;
  if (back) options = node.links.filter(l => !l.edge.dirt);
  const link = options[Math.floor(random() * options.length)] ?? node.links[0];
  const share = link.edge.width >= 15 ? (random() < 0.5 ? 0.13 : 0.34) : 0.23;
  const reach = Math.max(driver.edge.width, link.edge.width) * 0.55 + 3;
  const before = trim([...driver.path].reverse(), reach).reverse();
  const after = trim(lane(link.edge, link.forward, share), reach);
  const bend = corner(before[Math.max(0, before.length - 2)], before[before.length - 1], after[0], after[1] ?? after[0]);
  if (node.signal && node.links.length >= 3 && !back) {
    const [ax, az] = before[Math.max(0, before.length - 3)], [bx, bz] = before[before.length - 1];
    driver.stops.push({ node, axis: Math.abs(bx - ax) > Math.abs(bz - az) ? 0 : 1, at: before.length - 1 });
  }
  driver.path = [...before, ...bend, ...after];
  driver.i = Math.min(driver.i, driver.path.length - 2);
  Object.assign(driver, { edge: link.edge, forward: link.forward });
}

/**
 * What this driver does now.
 * driver: { x, z, yaw, now (its speed), cruise, path... }, others: [{ x, z }]
 * Returns { speed, turn (yaw rate) }.
 */
export function drive(driver, others, time, dt, random = Math.random) {
  const fx = Math.sin(driver.yaw), fz = Math.cos(driver.yaw), v = driver.now ?? 0;
  if (driver.path.length - driver.i < 14) extend(driver, random);
  const path = driver.path;
  while (driver.i < path.length - 3) {
    const [x, z] = path[driver.i + 1];
    const near = Math.hypot(x - driver.x, z - driver.z), here = Math.hypot(path[driver.i][0] - driver.x, path[driver.i][1] - driver.z);
    if (near < here || (x - driver.x) * fx + (z - driver.z) * fz < 0.5) driver.i++; else break;
  }
  // the point to steer at
  const look = 3.5 + v * 0.45;
  let aim = path[path.length - 1];
  for (let k = driver.i + 1; k < path.length; k++) if (Math.hypot(path[k][0] - driver.x, path[k][1] - driver.z) >= look) { aim = path[k]; break; }

  // how fast the line ahead allows
  let speed = driver.cruise, along = Math.hypot(path[driver.i][0] - driver.x, path[driver.i][1] - driver.z);
  const distances = [along];
  for (let k = driver.i + 1; k < Math.min(path.length - 1, driver.i + 14); k++) {
    const [ax, az] = path[k - 1], [bx, bz] = path[k], [cx, cz] = path[k + 1];
    const step = Math.hypot(bx - ax, bz - az);
    along += step; distances.push(along);
    const bend = Math.abs(angleDiff(Math.atan2(cx - bx, cz - bz), Math.atan2(bx - ax, bz - az)));
    if (bend < 0.04) continue;
    const allowed = Math.sqrt(3.6 * Math.max(4, (step + Math.hypot(cx - bx, cz - bz)) / 2 / bend));
    speed = Math.min(speed, Math.sqrt(allowed * allowed + 2 * 4 * Math.max(0, along - 4)));
  }

  // lights
  let red = false;
  while (driver.stops.length && driver.stops[0].at < driver.i) driver.stops.shift();
  const stop = driver.stops[0];
  if (stop && stop.at - driver.i < 12) {
    const d = Math.hypot(path[stop.at][0] - driver.x, path[stop.at][1] - driver.z);
    const colour = light(stop.node, stop.axis, time);
    if (colour === 'red' || (colour === 'yellow' && d > v * 1.1 + 3)) {
      speed = Math.min(speed, Math.max(0, (d - 2.5) * 0.7));
      red = d < 14;
    }
  }

  // whoever is on the line ahead
  driver.ignore = Math.max(0, driver.ignore - dt);
  for (const other of others) {
    if (other === driver) continue;
    const dx = other.x - driver.x, dz = other.z - driver.z;
    if (Math.abs(dx) > 34 || Math.abs(dz) > 34 || dx * fx + dz * fz < 0.5) continue;
    for (let k = driver.i; k < driver.i + distances.length && k < path.length; k++) {
      if (Math.hypot(path[k][0] - other.x, path[k][1] - other.z) > 2.2) continue;
      const gap = Math.hypot(dx, dz) - 6;
      if (driver.ignore === 0) speed = Math.min(speed, Math.max(0, gap * 0.75));
      break;
    }
  }
  // two cars waiting for each other: after a while one creeps on
  driver.waiting = v < 0.4 && !red ? driver.waiting + dt : 0;
  if (driver.waiting > 5 + (driver.cruise % 1) * 4) { driver.ignore = 2.5; driver.waiting = 0; }
  if (driver.ignore > 0) speed = Math.min(speed, 3);

  const error = angleDiff(Math.atan2(aim[0] - driver.x, aim[1] - driver.z), driver.yaw);
  const next = v + clamp(speed - v, -9 * dt, 3.5 * dt);
  return { speed: next, turn: clamp(2 * next * Math.sin(clamp(error, -1.5, 1.5)) / Math.max(3, Math.hypot(aim[0] - driver.x, aim[1] - driver.z)), -2.2, 2.2) };
}

/** Drops the part of the line that is already driven. */
export function tidy(driver) {
  if (driver.i < 40) return;
  driver.path = driver.path.slice(driver.i);
  for (const stop of driver.stops) stop.at -= driver.i;
  driver.i = 0;
}
