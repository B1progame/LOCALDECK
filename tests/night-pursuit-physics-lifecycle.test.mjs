import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// TEST: Night Pursuit physics lifecycle: execute the actual engine cleanup and post-step loop with mock bodies.
test('removing a car twice or during collision processing never accesses the retired body', () => {
  const src = fs.readFileSync(new URL('../games/chase/main.js', import.meta.url), 'utf8');
  const cleanup = src.slice(src.indexOf('  const retiredCars = new WeakSet();'), src.indexOf('  const garage = createGarage();'));
  const start = src.indexOf('    for (const [car, before] of velocityBefore) {');
  const loop = src.slice(start, src.indexOf('    // into the sea',start));
  const run = new Function('assert', cleanup + `
    let removals = 0, reads = 0;
    const scene = { remove() {} };
    const make = () => { const c = { cooldown: 0, model: { root: {}, dispose() {} }, vehicle: { remove() { removals++; }, body: { linvel() { assert.ok(!retiredCars.has(c)); return {x:0,y:0,z:0}; } } } }; return c; };
    const a = make(), b = make();
    const velocityBefore = new Map([[a,{x:0,y:0,z:0}],[b,{x:0,y:0,z:0}]]);
    const dt = 1/60;
    const impact = car => { removeCar(a); removeCar(b); removeCar(b); };
    const read = car => { assert.ok(!retiredCars.has(car)); reads++; };
    const checkStrips = car => assert.ok(!retiredCars.has(car));
  ` + loop + '\nassert.equal(removals, 2); assert.equal(reads, 0);');
  run(assert);
});
