// The bike shop and the difficulty levels. A bike changes what the physics lets you do; a level changes how forgiving it is.
import { KIT } from './physics.js';

const rgb = n => n;
/** stats are shown as bars: top speed, pedalling power, handling, grip, how hard a landing may be. */
export const BIKES = [
  { id: 'rookie', name: ['Trail Rookie', 'Trail Rookie'], price: 0, text: ['Ein ehrliches Hardtail für den Anfang.', 'An honest hardtail to start with.'], colors: { jersey: rgb(0x1565d8), accent: rgb(0xffd22e), helmet: rgb(0xff5a1f), frame: rgb(0x2b6cdf) }, kit: {} },
  { id: 'enduro', name: ['Enduro 29', 'Enduro 29'], price: 1200, text: ['Mehr Federweg, mehr Grip, verzeiht Landungen.', 'More travel, more grip, forgives landings.'], colors: { jersey: rgb(0x1f9d55), accent: rgb(0xf4f4f4), helmet: rgb(0x111111), frame: rgb(0x1f9d55) }, kit: { power: 1.08, top: 24, agility: 1.08, grip: 1.1, landing: 14, angle: 0.92 } },
  { id: 'freeride', name: ['Freeride Pro', 'Freeride Pro'], price: 3200, text: ['Gebaut für Sprünge und Tricks: wendig und robust.', 'Built for jumps and tricks: nimble and tough.'], colors: { jersey: rgb(0xd9318a), accent: rgb(0x1a1a2e), helmet: rgb(0xffd22e), frame: rgb(0xd9318a) }, kit: { power: 1.12, top: 26, agility: 1.3, grip: 1.14, landing: 17, angle: 0.98, level: 1.2 } },
  { id: 'rocket', name: ['Downhill Rocket', 'Downhill Rocket'], price: 6500, text: ['Lang, stabil und brutal schnell bergab.', 'Long, stable and brutally fast downhill.'], colors: { jersey: rgb(0xe63946), accent: rgb(0x111111), helmet: rgb(0xffffff), frame: rgb(0xe63946) }, kit: { power: 1.25, top: 30, agility: 1.12, grip: 1.28, landing: 19, angle: 1.02, level: 1.1 } },
  { id: 'storm', name: ['E-Storm', 'E-Storm'], price: 9500, text: ['Motor am Tretlager: die Puste geht nie aus.', 'A motor at the cranks: you never run out of breath.'], colors: { jersey: rgb(0x00b4d8), accent: rgb(0x0a0f1e), helmet: rgb(0x00b4d8), frame: rgb(0x0a0f1e) }, kit: { power: 1.7, top: 32, agility: 1.15, grip: 1.2, landing: 18, angle: 1, motor: true } },
  { id: 'phantom', name: ['Phantom', 'Phantom'], price: 15000, text: ['Das Beste, was es gibt. Fast nicht zu stoppen.', 'The best there is. Almost impossible to stop.'], colors: { jersey: rgb(0x7c3aed), accent: rgb(0xfacc15), helmet: rgb(0x7c3aed), frame: rgb(0x16101f) }, kit: { power: 1.5, top: 36, agility: 1.4, grip: 1.36, landing: 22, angle: 1.08, level: 1.25, motor: true } },
];

/** Easy forgives everything. Pro takes every help away and pays more. */
export const LEVELS = [
  { id: 'easy', name: ['Leicht', 'Easy'], score: 0.8, cash: 0.8, kit: { assist: true, landing: 5, angle: 0.22, grip: 1.12, level: 1.2 } },
  { id: 'normal', name: ['Normal', 'Normal'], score: 1, cash: 1, kit: {} },
  { id: 'hard', name: ['Schwer', 'Hard'], score: 1.35, cash: 1.4, kit: { assist: false, landing: -1.5, angle: -0.06, power: 0.96 } },
  { id: 'pro', name: ['Profi', 'Pro'], score: 1.8, cash: 2, kit: { assist: false, landing: -3.2, angle: -0.11, grip: 0.9, power: 0.94, level: 0.85 } },
];

const bikeOf = id => BIKES.find(b => b.id === id) ?? BIKES[0];
const levelOf = id => LEVELS.find(l => l.id === id) ?? LEVELS[1];
export { bikeOf, levelOf };

/** The numbers the physics uses for this bike on this level. */
export function kitFor(bikeId, levelId) {
  const bike = { ...KIT, ...bikeOf(bikeId).kit }, level = levelOf(levelId).kit;
  const out = { ...bike };
  for (const [key, value] of Object.entries(level)) {
    if (key === 'assist') out.assist = value;
    else if (key === 'landing' || key === 'angle') out[key] = bike[key] + value;
    else out[key] = bike[key] * value;
  }
  return out;
}

/** 0..1 for the stat bars of a bike. */
export function stats(bikeId) {
  const k = { ...KIT, ...bikeOf(bikeId).kit };
  return [
    ['Tempo', 'Speed', (k.top - 18) / 20], ['Antritt', 'Pedal power', (k.power - 0.8) / 1.0], ['Handling', 'Handling', (k.agility - 0.8) / 0.7],
    ['Grip', 'Grip', (k.grip - 0.9) / 0.55], ['Landung', 'Landing', (k.landing - 10) / 14],
  ].map(([de, en, v]) => [de, en, Math.max(0.05, Math.min(1, v))]);
}
