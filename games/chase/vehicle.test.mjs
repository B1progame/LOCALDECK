// Measures the car without a browser: node games/chase/vehicle.test.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { createVehicle, turn } from './vehicle.js';

await RAPIER.init();
const dt = 1 / 60;
function setup() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(2000, 1, 2000).setTranslation(0, -1, 0));
  const car = createVehicle(RAPIER, world, { x: 0, y: 0.8, z: 0 });
  const run = (seconds, input, each) => {
    for (let i = 0; i < seconds / dt; i++) { car.step({ throttle: 0, brake: 0, steer: 0, ...input }, dt); world.step(); each?.(i * dt); }
  };
  run(1.5, {});
  return { world, car, run };
}
const heading = car => { const f = turn({ x: 0, y: 0, z: 1 }, car.body.rotation()); return Math.atan2(f.x, f.z) * 180 / Math.PI; };
const upright = car => turn({ x: 0, y: 1, z: 0 }, car.body.rotation()).y;

{
  const { car, run } = setup();
  console.log('rest height', car.body.translation().y.toFixed(3), 'grounded', car.state.grounded);
  let to100 = null;
  run(12, { throttle: 1 }, t => { if (to100 === null && car.state.forward > 27.8) to100 = t; });
  console.log('0-100 km/h', to100?.toFixed(1), 's, after 12 s', (car.state.forward * 3.6).toFixed(0), 'km/h, gear', car.state.gear, 'drift x', car.body.translation().x.toFixed(2));
  const z = car.body.translation().z;
  let stop = null;
  run(8, { brake: 1 }, () => { if (stop === null && car.state.forward < 0.5) stop = car.body.translation().z - z; });
  console.log('braking distance', stop?.toFixed(0), 'm, reverse speed', (car.state.forward * 3.6).toFixed(0));
}
for (const [name, speed] of [['slow', 12], ['fast', 30], ['very fast', 45]]) {
  const { car, run } = setup();
  run(20, { throttle: 1 }, () => { if (car.state.forward > speed) car.body.setLinvel({ x: 0, y: car.body.linvel().y, z: speed }, true); });
  const from = heading(car);
  let low = 1;
  run(1.5, { steer: 1, throttle: 0.5 }, () => { low = Math.min(low, upright(car)); });
  console.log(`${name} turn right: heading ${from.toFixed(0)} -> ${heading(car).toFixed(0)}, side speed ${car.state.slip.toFixed(1)}, lowest upright ${low.toFixed(2)}, x ${car.body.translation().x.toFixed(1)}`);
}
{
  const { car, run } = setup();
  run(4, { throttle: 1 });
  const from = heading(car);
  run(1, { steer: 1, handbrake: true });
  console.log('handbrake turn', (heading(car) - from).toFixed(0), 'deg, upright', upright(car).toFixed(2));
}
{
  const { car, run } = setup();
  car.state.flat[0] = true;
  run(5, { throttle: 1 });
  console.log('flat front left: x', car.body.translation().x.toFixed(2), 'speed', (car.state.forward * 3.6).toFixed(0), 'upright', upright(car).toFixed(2));
}
