// Riding physics: a rigid body in the vertical plane on two sprung wheels, plus heading, travel direction and grip.
// Gravity, slopes, jumps, wheelies and going over the bars all come out of the same forces.
import { clamp, damp, angleDiff } from '../shared/util.js';

export const G = 9.81;
const MASS = 90, INERTIA = 21, COM = 0.95, WHEEL = 0.6, SHIFT = 0.27;
const SPRING = 7000, DAMP_IN = 700, DAMP_OUT = 900, STOP = 52000, TRAVEL = 0.17;
export const SAG = MASS * G / 2 / SPRING;
const SUB = 1 / 240;

/** What bike and difficulty change: pedalling, top speed, nimbleness, tyre grip, how hard a landing may be. */
export const KIT = { power: 1, top: 22, agility: 1, grip: 1, landing: 12.5, angle: 0.88, level: 1, assist: true, motor: false };

export function createRider(terrain, z = -2, kit = KIT) {
  const x = terrain.trailX(z), yaw = Math.atan2(terrain.trailX(z + 6) - x, 6);
  const pitch = Math.atan((terrain.height(x, z + WHEEL) - terrain.height(x, z - WHEEL)) / (WHEEL * 2));
  return {
    kit, x, z, y: terrain.height(x, z) + COM - SAG, vy: 0, pitch, omega: 0, yaw, course: yaw, speed: 0,
    front: true, rear: true, air: false, ref: pitch, airTime: 0, lean: 0, shift: 0, roll: 0, preload: 0, hopHeld: false,
    stamina: 1, sprinting: false, squashF: 0, squashR: 0, trick: 0, spin: 0, wheelie: 0, stoppie: 0, drift: 0,
    skid: 0, surface: terrain.surface(x, z), crashed: false,
  };
}

/** Angle of the ground under the bike along its heading. */
const slopeAngle = (terrain, s) => {
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  return Math.atan((terrain.height(s.x + fx * WHEEL, s.z + fz * WHEEL) - terrain.height(s.x - fx * WHEEL, s.z - fz * WHEEL)) / (WHEEL * 2));
};

function substep(s, input, terrain, dt, events) {
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const surface = s.surface;
  const before = s.shift;
  s.shift = damp(s.shift, input.lean, 9, dt);
  const c = Math.cos(s.pitch), sn = Math.sin(s.pitch);

  // where the two wheels are and how far their suspension is compressed
  const wheels = [WHEEL - SHIFT * s.shift, -(WHEEL + SHIFT * s.shift)].map((along, i) => {
    const rx = along * c + COM * sn, ry = along * sn - COM * c;
    const wx = s.x + fx * rx, wz = s.z + fz * rx;
    const floor = terrain.height(wx, wz);
    let grade = clamp((terrain.height(wx + fx * 0.12, wz + fz * 0.12) - terrain.height(wx - fx * 0.12, wz - fz * 0.12)) / 0.24, -1.4, 1.4);
    if (grade < -1.1) grade = 0;   // the lip of a ramp is an edge, not a slope that pushes
    const depth = floor - (s.y + ry);
    const closing = grade * (s.speed * Math.cos(angleDiff(s.course, s.yaw)) - ry * s.omega) - (s.vy + rx * s.omega);
    let force = 0;
    if (depth > 0) {
      const press = Math.min(depth, 0.34);
      force = SPRING * press + Math.max(0, press - TRAVEL) * STOP + (closing > 0 ? DAMP_IN : DAMP_OUT) * clamp(closing, -3, 6);
      force = Math.max(0, force);
    }
    if (i === 0) s.squashF = clamp(depth, 0, TRAVEL); else s.squashR = clamp(depth, 0, TRAVEL);
    return { rx, ry, grade, force, depth };
  });
  const [front, rear] = wheels;
  const wasAir = !s.front && !s.rear;
  s.front = front.force > 0; s.rear = rear.force > 0;
  s.air = !s.front && !s.rear;

  // pedalling, brakes, rolling resistance: forces along the ground, limited by what each wheel can grip
  const v = s.speed;
  const k = s.kit;
  const power = (s.sprinting ? 1500 : 900) * k.power;
  const drive = s.rear ? input.pedal * Math.min((s.sprinting ? 680 : 500) * k.power, power / Math.max(v, 1)) * clamp((k.top - v) / 4) : 0;
  const weight = MASS * G;
  let brakeRear = input.brake * 560, brakeFront = input.brake * 420 + input.front * 800;
  if (k.assist && !input.front && rear.force < weight * 0.2) brakeFront = 0;          // the automatic front brake never throws you over
  // weight back: the rider eases off as soon as the rear wheel gets light
  if (input.lean < -0.3) brakeFront *= clamp(1 + (s.pitch - slopeAngle(terrain, s) + 0.1) * 7) * (rear.force < weight * 0.1 ? 0.5 : 1);
  brakeRear = Math.min(brakeRear, surface.grip * rear.force);
  brakeFront = Math.min(brakeFront, surface.grip * front.force);
  const stop = v > 0.05 ? 1 : 0;
  const along = [
    -(brakeFront + surface.roll * front.force) * stop,
    drive - (brakeRear + surface.roll * rear.force) * stop,
  ];

  let ax = 0, ay = -G, torque = 0;
  wheels.forEach((w, i) => {
    const n = 1 / Math.sqrt(1 + w.grade * w.grade);
    // push at right angles to the ground, then the force along it
    const Fx = -w.force * w.grade * n + along[i] * n, Fy = w.force * n + along[i] * w.grade * n;
    ax += Fx / MASS; ay += Fy / MASS;
    torque += w.rx * Fy - w.ry * Fx;
  });
  // air drag, much less when crouched
  ax -= Math.sign(v) * v * v * (input.hop ? 0.25 : 0.35) / MASS;
  // pumping: pressing down on the back of a bump gains speed
  if (input.hop && !s.air) ax += Math.max(0, -(front.grade + rear.grade) / 2) * 1.1;

  // what the rider does with their body
  const ground = slopeAngle(terrain, s);
  const rel = angleDiff(s.pitch, ground);
  torque += -(s.shift - before) / dt * 0.9 * INERTIA * (s.air ? 0 : 1);   // a quick pull or push on the bars
  if (s.air) {
    if (input.trick && Math.abs(input.lean) > 0.2) torque += -input.lean * INERTIA * 15 * k.agility;
    else {
      torque += -input.lean * INERTIA * 4.5 * k.agility;
      if (Math.abs(input.lean) < 0.2) {
        // without input the rider levels the bike for the landing
        const aim = Math.atan(clamp((s.vy / Math.max(6, v)) * 0.45 + Math.tan(clamp(ground, -1, 1)) * 0.55, -1.2, 1.2));
        torque += INERTIA * (angleDiff(aim, s.pitch) * 11 - s.omega * 4.2) * k.level;
      } else torque -= INERTIA * s.omega * 1.5;
    }
  } else {
    torque -= INERTIA * s.omega * (s.front && s.rear ? 3.5 : 1.6);
    // pulled back on the bars: the rider balances the bike on the rear wheel
    if (s.rear && input.lean < -0.35 && input.front < 0.3 && s.speed > 2) torque += -rear.rx * rear.force * clamp(-s.shift) + INERTIA * ((0.45 - rel) * 17 - s.omega * 2.5);
    if (!s.front && rel > 0.75) torque -= INERTIA * (rel - 0.75) * 55;
    if (s.front && !s.rear && input.lean > -0.2 && rel < -0.45 && !input.front) torque += INERTIA * (-0.45 - rel) * 30;
    if (input.lean > -0.2 && input.lean < 0.2 && !input.front && Math.abs(rel) > 0.12 && !(s.front && s.rear)) torque -= INERTIA * rel * 7;
  }

  s.vy += ay * dt;
  s.y += s.vy * dt;
  s.omega += torque / INERTIA * dt;
  s.omega = clamp(s.omega, -11, 11);
  s.pitch += s.omega * dt;
  s.speed = Math.max(0, v + ax * dt * (Math.cos(angleDiff(s.course, s.yaw)) < 0 ? -1 : 1));

  // steering: the nose turns at once, the direction of travel only as fast as the tyres can grip
  const rate = 2.5 * s.kit.agility / (1 + s.speed * 0.065) * clamp(s.speed / 2.2, 0.25, 1);
  const oldCourse = s.course;
  if (!s.air) {
    s.yaw -= s.lean * rate * (s.front ? 1 : 0.35) * dt;
    const loose = input.brake > 0.5 && s.speed > 6 && Math.abs(s.lean) > 0.55 ? 0.55 : 1;
    const most = surface.grip * G * 1.2 * loose / Math.max(s.speed, 2.5) * dt;
    const slip = angleDiff(s.yaw, s.course);
    s.course += clamp(slip, -most, most);
    s.yaw -= slip * Math.min(1, dt * 2.2 * surface.grip);
    s.speed = Math.max(0, s.speed - Math.abs(Math.sin(slip)) * surface.grip * G * 0.5 * dt);
    s.skid = Math.abs(angleDiff(s.yaw, s.course));
  } else {
    if (input.trick && Math.abs(input.steer) > 0.5) { const turn = Math.sign(input.steer) * 7.4 * s.kit.agility * dt; s.spin -= turn; s.yaw -= turn; }
    else {
      s.yaw -= input.steer * 0.5 * dt; s.course -= input.steer * 0.5 * dt;
      const back = angleDiff(s.course, s.yaw) * Math.min(1, dt * 2.6);
      s.yaw += back; s.spin += back;
    }
    s.skid = 0;
  }
  const turning = angleDiff(s.course, oldCourse) / dt;
  s.roll = damp(s.roll, s.air ? s.lean * 0.18 : clamp(-Math.atan(s.speed * turning / G), -0.75, 0.75), 10, dt);
  s.x += Math.sin(s.course) * s.speed * dt;
  s.z += Math.cos(s.course) * s.speed * dt;

  // landing, falling over the front or the back, hitting the ground with the body
  if (wasAir && !s.air && s.airTime > 0.18) land(s, terrain, wheels, events);
  s.airTime = s.air ? s.airTime + dt : 0;
  if (s.crashed) return;
  // the ground the bike was last flat on says how far it has tipped
  if (s.air || (s.front && s.rear)) s.ref = damp(s.ref, clamp(ground, -0.6, 0.6), 7, dt);
  const tip = angleDiff(s.pitch, s.ref);
  if (s.front && !s.rear && tip < -1.05) crash(s, events, 'bars');
  else if (s.rear && !s.front && tip > 1.4) crash(s, events, 'loop');
  else if (s.y - terrain.height(s.x, s.z) < 0.3) crash(s, events, 'hard');
  else if (!s.air && s.skid > 1.05 && s.speed > 6) crash(s, events, 'slide');

  // a log across the trail: hop over it or go down
  for (const log of terrain.logs) {
    if (Math.abs(s.z - log.z) > 1.5 || Math.abs(s.x - log.x) > log.half) continue;
    wheels.forEach((w, i) => {
      const was = s.z + fz * w.rx - Math.cos(s.course) * s.speed * dt, is = s.z + fz * w.rx;
      if (!(was < log.z && is >= log.z)) return;
      const clear = s.y + w.ry - log.top;
      if (clear >= -0.04) return;
      if (clear < -0.2 && i === 0 && s.speed > 6) return crash(s, events, 'log');
      s.vy += Math.min(1.6, -clear * 6); s.speed *= clear < -0.2 ? 0.45 : 0.85; s.omega += i === 0 ? 1 : -1;
      events.push({ type: 'bump', force: -clear });
    });
  }
}

function crash(s, events, reason) {
  if (s.crashed) return;
  s.crashed = true;
  // nose far down at the moment of the fall means over the handlebars
  if ((reason === 'hard' || reason === 'angle') && angleDiff(s.pitch, s.ref) < -0.7) reason = 'bars';
  events.push({ type: 'crash', reason, speed: s.speed });
}

function land(s, terrain, wheels, events) {
  const ground = slopeAngle(terrain, s);
  const grade = Math.tan(clamp(ground, -1.2, 1.2));
  const impact = Math.max(0, (grade * s.speed - s.vy) * Math.cos(ground));
  const flips = Math.round((s.pitch - ground) / (Math.PI * 2));
  s.pitch -= flips * Math.PI * 2;
  const spins = Math.round(s.spin / (Math.PI * 2));
  s.yaw += spins * Math.PI * 2;
  const slip = Math.abs(angleDiff(s.yaw, s.course));
  events.push({ type: 'land', impact, air: s.airTime, flips, spins: Math.abs(spins), trick: s.trick });
  if (Math.abs(angleDiff(s.pitch, ground)) > s.kit.angle) crash(s, events, 'angle');
  else if (slip > s.kit.angle + 0.05 && s.speed > 4) crash(s, events, 'angle');
  else if (impact > s.kit.landing) crash(s, events, 'hard');
  else {
    // legs and suspension take the rest of the blow
    s.omega *= 0.4;
    s.vy = Math.max(s.vy, grade * s.speed - impact * 0.35);
    s.speed *= 1 - clamp((impact - 5) * 0.025 + slip * 0.2, 0, 0.35);
  }
  s.spin = 0;
  s.trick = 0;
}

/**
 * Advances the rider by `dt` seconds. `input`: steer -1..1, pedal 0..1, brake 0..1, front 0..1,
 * lean -1 (back) .. 1 (forward), hop (held), trick, sprint. Returns what happened.
 */
export function stepRider(s, input, terrain, dt) {
  const events = [];
  if (s.crashed) return events;
  const ground = terrain.surface(s.x, s.z);
  s.surface = s.kit.grip === 1 ? ground : { ...ground, grip: ground.grip * s.kit.grip };
  s.lean = damp(s.lean, input.steer, 9, dt);
  s.sprinting = Boolean(input.sprint && input.pedal > 0 && s.stamina > 0.02 && !s.air);
  s.stamina = clamp(s.stamina + (s.sprinting ? (s.kit.motor ? -0.07 : -0.24) : 0.13) * dt);

  // bunny hop: crouch while held, spring up on release
  if (input.hop) s.preload = Math.min(1, s.preload + dt * 3.2);
  else if (s.hopHeld && (s.rear || s.front)) {
    const strength = 0.45 + s.preload * 0.55;
    s.vy = Math.max(s.vy, 0) + 4.4 * strength;
    s.y += 0.05;
    s.omega += 0.9 * strength;
    events.push({ type: 'hop', strength });
    s.preload = 0;
  } else s.preload = 0;
  s.hopHeld = input.hop;
  if (s.air && input.trick && s.airTime > 0.1) s.trick += dt;

  const steps = Math.max(1, Math.round(dt / SUB));
  for (let i = 0; i < steps && !s.crashed; i++) substep(s, input, terrain, dt / steps, events);

  // balancing on one wheel
  for (const [key, up] of [['wheelie', s.rear && !s.front], ['stoppie', s.front && !s.rear]]) {
    if (up && s.speed > 2.5 && !s.crashed) s[key] += dt;
    else if (s[key] > 0 && (s.front || s.crashed)) {
      if (s[key] > 0.8 && !s.crashed && (key === 'wheelie' || s.rear)) events.push({ type: key, seconds: s[key] });
      s[key] = 0;
    }
  }
  if (!s.air && s.skid > 0.3 && s.speed > 7) s.drift += dt;
  else if (s.drift > 0) {
    if (s.drift > 0.6 && !s.crashed) events.push({ type: 'drift', seconds: s.drift });
    s.drift = 0;
  }
  return events;
}
