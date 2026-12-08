// TEST: Night Pursuit wanted level and navigation
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshWanted, collectLoot, advanceWanted, lootTarget, objectiveColor, bankLoot, lootStars, STAR_SECONDS, BLUE } from '../games/chase/wantedObjective.js';
import { createGarage } from '../games/chase/garage.js';
import { HIDEOUT, route } from '../games/chase/map.js';
const state = () => ({ loot: 0, stars: 0, rammed: 0, forced: 0, routeIn: 1, ...freshWanted() });
const tick = (g, n) => { g.stars = advanceWanted(g, n); return g.stars; };
const pickup = (g, amount = 40000) => collectLoot(g, amount, 60, -72);
test('Night Pursuit TEST: initial stars match original thresholds', () => {
  for (const [amount, expected] of [[1,1],[5000,2],[25000,3],[70000,4],[150000,5]]) {
    const g = state(); pickup(g, amount); assert.equal(lootStars(amount), expected); assert.equal(tick(g, 0), expected);
  }
});
test('Night Pursuit TEST: one star per interval; money remains unchanged; no automatic regeneration', () => {
  const g = state(); pickup(g); assert.equal(tick(g, STAR_SECONDS - 0.1), 3);
  assert.equal(tick(g, 0.1), 2); assert.equal(tick(g, STAR_SECONDS), 1); assert.equal(tick(g, STAR_SECONDS), 0);
  assert.equal(tick(g, 120), 0); assert.equal(g.loot, 40000);
});
test('Night Pursuit TEST: fixed 60 Hz simulation reaches zero', () => {
  const g = state(); pickup(g);
  for (let i=0; i<STAR_SECONDS*3*60; i++) tick(g, 1/60);
  assert.equal(g.stars, 0); assert.equal(g.loot, 40000);
});
test('Night Pursuit TEST: additional pickup is a new event; zero cash missions retain forced stars', () => {
  const g = state(); pickup(g); tick(g, 100); pickup(g, 40000); assert.equal(tick(g, 0), 4);
  const mission = state(); mission.forced=3; assert.equal(advanceWanted(mission, 100, true),3);
  const previous = g.wantedTime; advanceWanted(g, 100, true); assert.equal(g.wantedTime, previous);
});
test('Night Pursuit TEST: blue checkpoint then blue garage; ordinary route stays yellow', () => {
  const g = state(); pickup(g); tick(g, 0);
  const checkpoint = lootTarget(g, HIDEOUT); assert.equal(checkpoint.kind, 'wanted-checkpoint');
  assert.equal(objectiveColor(checkpoint), BLUE);
  const points = route(60, -72, checkpoint.x, checkpoint.z); assert.ok(points.length > 1);
  assert.deepEqual(points.at(-1), [checkpoint.x, checkpoint.z]);
  tick(g, 100); const home = lootTarget(g, HIDEOUT); assert.equal(home.kind, 'wanted-home');
  assert.deepEqual([home.x,home.z], [HIDEOUT.x,HIDEOUT.z]); assert.equal(objectiveColor(home), BLUE);
  assert.equal(objectiveColor(null), '#ffbf2f'); assert.equal(lootTarget(g, HIDEOUT, true), null);
});
test('Night Pursuit TEST: bank only at zero, no duplicate, actual garage storage survives restart', () => {
  const data = new Map(); const old = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}});
  try {
    const garage = createGarage(); const before = garage.save.cash;
    const g = state(); pickup(g); tick(g, 0);
    assert.equal(bankLoot(g,garage),0); assert.equal(g.loot,40000);
    tick(g,100); assert.equal(bankLoot(g,garage),40000); assert.equal(g.loot,0);
    assert.equal(bankLoot(g,garage),0); assert.equal(garage.save.cash,before+40000);
    assert.equal(createGarage().save.cash,before+40000); assert.equal(lootTarget(g,HIDEOUT),null);
  } finally { if(old) Object.defineProperty(globalThis,'localStorage',old); else delete globalThis.localStorage; }
});
test('Night Pursuit TEST: helper is wired into the engine and both maps', () => {
  const main=readFileSync(new URL('../games/chase/main.js',import.meta.url),'utf8');
  const radar=readFileSync(new URL('../games/chase/radar.js',import.meta.url),'utf8');
  assert.match(main,/collectLoot\(game, here\.loot/);
  assert.match(main,/advanceWanted\(game, dt, Boolean\(jobs\.active\), /);
  assert.match(main,/bankLoot\(game, garage\)/);
  assert.match(main,/lootTarget\(game, HIDEOUT/);
  assert.match(main,/safeRenderer/);
  assert.equal((radar.match(/objectiveColor\(state\.target\)/g)||[]).length,2);
});

test('the star countdown only runs while no patrol can see you', () => {
  const g = state(); pickup(g);
  const heat = g.wantedHeat;
  for (let i = 0; i < 60 * STAR_SECONDS * 2; i++) g.stars = advanceWanted(g, 1 / 60, false, true);
  assert.equal(g.wantedHeat, heat, 'stars stay while you are watched');
  for (let i = 0; i < 60 * STAR_SECONDS + 5; i++) g.stars = advanceWanted(g, 1 / 60, false, false);
  assert.equal(g.wantedHeat, heat - 1, 'one star falls after STAR_SECONDS out of sight');
});
