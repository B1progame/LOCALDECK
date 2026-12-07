// A car as a rigid body on four sprung wheels (Rapier ray cast vehicle), with engine, gearbox, aerodynamics,
// handbrake and tyres that can go flat. No graphics in here, so it can be measured without a browser.

export const WHEELS = [[-0.82, 1.42], [0.82, 1.42], [-0.82, -1.38], [0.82, -1.38]];   // x, z: front pair first
export const RADIUS = 0.36;
export const REST = 0.34;
const GEARS = [3.4, 2.2, 1.62, 1.25, 1.02, 0.86];
const FINAL = 3.7;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Rotates a vector by a quaternion. */
export function turn(v, q, out = { x: 0, y: 0, z: 0 }) {
  const { x, y, z } = v;
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  out.x = x + q.w * tx + q.y * tz - q.z * ty;
  out.y = y + q.w * ty + q.z * tx - q.x * tz;
  out.z = z + q.w * tz + q.x * ty - q.y * tx;
  return out;
}

export function createVehicle(RAPIER, world, { x, y, z, yaw = 0, mass = 1450, power = 1, top = 75, steady = false } = {}) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(x, y, z)
    .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
    .setCanSleep(false).setCcdEnabled(true)
    .setAdditionalMassProperties(mass, { x: 0, y: -0.28, z: 0.06 }, { x: mass * 1.55, y: mass * 1.75, z: mass * 0.55 }, { x: 0, y: 0, z: 0, w: 1 }));
  // the shell: low body and cabin. Mass comes from the properties above.
  const shell = [
    RAPIER.ColliderDesc.roundCuboid(0.82, 0.2, 2.12, 0.1).setTranslation(0, 0.12, 0.02),
    RAPIER.ColliderDesc.roundCuboid(0.66, 0.2, 0.85, 0.1).setTranslation(0, 0.55, -0.25),
  ].map(desc => world.createCollider(desc.setDensity(0).setFriction(0.35).setRestitution(0.12), body));

  const controller = world.createVehicleController(body);
  controller.indexUpAxis = 1;
  controller.setIndexForwardAxis = 2;
  WHEELS.forEach(([wx, wz], i) => {
    controller.addWheel({ x: wx, y: -0.02, z: wz }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, RADIUS);
    controller.setWheelSuspensionStiffness(i, 30);
    controller.setWheelSuspensionCompression(i, 3.4);
    controller.setWheelSuspensionRelaxation(i, 4.6);
    controller.setWheelMaxSuspensionTravel(i, 0.26);
    controller.setWheelMaxSuspensionForce(i, 60000);
  });

  const state = {
    gear: 1, rpm: 900, speed: 0, forward: 0, slip: 0, steer: 0, shift: 0, grounded: 4, upsideDown: 0,
    flat: [false, false, false, false], engine: 1, manual: false, boost: false,
    assist: 0, tyres: 1,
  };
  const v = { x: 0, y: 0, z: 0 };

  return {
    body, shell, controller, state, mass,
    /** input: throttle 0..1, brake 0..1, steer -1..1 (right is positive), handbrake, boost */
    step(input, dt) {
      const q = body.rotation(), vel = body.linvel();
      const fwd = turn({ x: 0, y: 0, z: 1 }, q), side = turn({ x: 1, y: 0, z: 0 }, q), up = turn({ x: 0, y: 1, z: 0 }, q);
      const forward = vel.x * fwd.x + vel.y * fwd.y + vel.z * fwd.z;
      const lateral = vel.x * side.x + vel.y * side.y + vel.z * side.z;
      state.forward = forward;
      state.speed = Math.hypot(vel.x, vel.y, vel.z);
      state.upsideDown = up.y < 0.25 ? state.upsideDown + dt : 0;
      let grounded = 0;
      for (let i = 0; i < 4; i++) if (controller.wheelIsInContact(i)) grounded++;
      state.grounded = grounded;
      state.slip = grounded ? Math.abs(lateral) + (input.handbrake && Math.abs(forward) > 6 ? 4 : 0) : 0;

      // steering gets lighter the faster the car goes
      const lock = 0.62 / (1 + Math.abs(forward) / 19);
      const pull = (state.flat[0] ? -0.07 : 0) + (state.flat[1] ? 0.07 : 0);
      state.steer += clamp(input.steer - state.steer, -dt * 4.5, dt * 4.5);
      const angle = -(state.steer + pull * clamp(Math.abs(forward) / 20, 0, 1)) * lock;
      controller.setWheelSteering(0, angle);
      controller.setWheelSteering(1, angle);

      // engine and automatic gearbox
      const reverse = forward < 1.2 && input.brake > 0.1 && input.throttle < 0.1;
      const wheelRate = Math.abs(forward) / (2 * Math.PI * RADIUS) * 60;
      state.rpm = clamp(wheelRate * GEARS[state.gear - 1] * FINAL, 950, 7600);
      if (grounded === 0) state.rpm = clamp(state.rpm + input.throttle * 2600, 950, 7600);
      state.shift = Math.max(0, state.shift - dt);
      if (!state.manual && state.shift === 0) {
        if (state.rpm > 6500 && state.gear < GEARS.length && forward > 0) { state.gear++; state.shift = 0.28; }
        else if (state.rpm < 2900 && state.gear > 1) { state.gear--; state.shift = 0.2; }
      }
      const boost = input.boost && input.throttle > 0;
      state.boost = boost;
      // torque is strongest in the middle of the rev range
      const band = clamp(state.rpm / 7600, 0, 1);
      const torque = (0.78 + Math.sin(band * Math.PI) * 0.34) * (state.rpm > 7500 ? 0.1 : 1);
      let drive = 0;
      if (reverse) drive = forward > -11 ? -input.brake * 4200 : 0;
      else if (input.throttle > 0 && forward < top * (boost ? 1.18 : 1)) {
        drive = input.throttle * 3900 * GEARS[state.gear - 1] * torque * (state.shift > 0 ? 0.35 : 1);
        drive = Math.min(drive, 11500) * power * state.engine * (boost ? 1.55 : 1);
      }
      const braking = !reverse && input.brake > 0.05;
      const flats = state.flat.filter(Boolean).length;
      for (let i = 0; i < 4; i++) {
        const front = i < 2, flat = state.flat[i];
        controller.setWheelRadius(i, flat ? RADIUS - 0.09 : RADIUS);
        // rear wheel drive with some help from the front
        controller.setWheelEngineForce(i, braking ? 0 : drive * (front ? 0.14 : 0.36));
        let brake = braking ? input.brake * (front ? 66 : 44) : drive === 0 ? 1.5 : 0;
        if (input.handbrake && !front) brake = 26;
        if (flat) brake += clamp(Math.abs(forward) / 8, 0, 4);
        controller.setWheelBrake(i, brake);
        // the rear holds a little better than the front, so the car runs wide before it spins
        let grip = flat ? 0.75 : (front ? 2.5 : 2.7) * state.tyres;
        let sideways = flat ? 0.35 : front ? 0.95 : 1.15;
        if (input.handbrake && !front) { grip = 1.15; sideways = 0.52; }
        // with the help turned down, hard throttle in a turn lets the rear step out
        else if (!front && input.throttle > 0.8 && Math.abs(state.steer) > 0.6 && Math.abs(forward) < 24) sideways *= 0.7 + 0.3 * state.assist;
        controller.setWheelFrictionSlip(i, grip);
        controller.setWheelSideFrictionStiffness(i, sideways);
      }
      controller.updateVehicle(dt, undefined, undefined, collider => !collider.isSensor() && !shell.includes(collider));

      // air drag, rolling resistance and downforce
      body.resetForces(false);
      body.resetTorques(false);
      const drag = 0.42 + flats * 0.25;
      body.addForce({ x: -vel.x * state.speed * drag - vel.x * 14, y: -(grounded ? state.speed * state.speed * 1.1 : 0), z: -vel.z * state.speed * drag - vel.z * 14 }, true);
      if (steady && up.y < 0.9) {
        // police drivers are not meant to roll about: a push back towards the wheels
        const w = body.angvel(), k = mass * 9;
        body.addTorque({ x: -up.z * k - w.x * mass * 1.5, y: 0, z: up.x * k - w.z * mass * 1.5 }, true);
      }
      if (grounded < 2 && !state.upsideDown) {
        // wheels off the ground: the spin around the long axis dies down, so crests do not roll the car
        const w = body.angvel(), roll = w.x * fwd.x + w.y * fwd.y + w.z * fwd.z, damping = -roll * mass * 1.7;
        body.addTorque({ x: fwd.x * damping, y: fwd.y * damping, z: fwd.z * damping }, true);
      }
      if (grounded === 0 && !state.upsideDown) {
        // a little control in the air: nose up/down with throttle and brake, turn with steering
        const pitch = (input.brake - input.throttle) * 2200, yawTorque = -input.steer * 1500;
        body.addTorque({ x: side.x * -pitch + up.x * yawTorque, y: side.y * -pitch + up.y * yawTorque, z: side.z * -pitch + up.z * yawTorque }, true);
      } else if (grounded >= 2) {
        // anti roll bars: keep the body from tipping in hard turns
        const roll = -side.y;
        body.addTorque({ x: fwd.x * -roll * 9000, y: fwd.y * -roll * 9000, z: fwd.z * -roll * 9000 }, true);
        if (state.assist > 0 && !input.handbrake && !flats && Math.abs(forward) > 4) {
          // stability control: the car only turns as fast as the front wheels ask for, and slides get caught
          const w = body.angvel(), yawRate = w.x * up.x + w.y * up.y + w.z * up.z;
          const wanted = clamp(forward * Math.tan(angle) / 2.8, -9.5 / Math.abs(forward), 9.5 / Math.abs(forward));
          const excess = Math.abs(yawRate) > Math.abs(wanted) || yawRate * wanted < 0 ? wanted - yawRate : 0;
          const twist = excess * mass * 6.5 * state.assist;
          const push = -clamp(lateral, -6, 6) * mass * 1.7 * state.assist;
          body.addTorque({ x: up.x * twist, y: up.y * twist, z: up.z * twist }, true);
          body.addForce({ x: side.x * push, y: 0, z: side.z * push }, true);
        }
      }
    },
    shiftGear(by) { state.gear = clamp(state.gear + by, 1, GEARS.length); state.shift = 0.2; },
    /** Puts the car back on its wheels. */
    recover(at) {
      const p = at ?? body.translation(), fwd = turn({ x: 0, y: 0, z: 1 }, body.rotation(), v);
      const yaw = at?.yaw ?? Math.atan2(fwd.x, fwd.z);
      body.setTranslation({ x: p.x, y: p.y + 1.1, z: p.z }, true);
      body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      state.upsideDown = 0; state.gear = 1;
    },
    remove() { world.removeVehicleController(controller); world.removeRigidBody(body); },
  };
}
