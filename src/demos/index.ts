/* Built-in demo projects. Each is a self-contained offline HTML file with an embedded LocalDeck manifest.
   They are only added to the library when the user turns demos on, and removed again when turned off. */
import neonDrift from './neon-drift.html?raw';
import ableitungen from './ableitungen.html?raw';
import photosynthese from './photosynthese-quiz.html?raw';
import pendulum from './pendulum-lab.html?raw';
import palette from './pixel-palette.html?raw';
import revolution from './franzoesische-revolution.html?raw';
import pomodoro from './pomodoro-focus.html?raw';
import sorting from './sorting-visualizer.html?raw';
import gravity from './gravity-lab.html?raw';
import sand from './sand-studio.html?raw';
import beat from './beat-studio.html?raw';
import { analyzeFiles } from '../services/importer';
import { createItem, deleteItem, getSettings, hasPhotoCover, replaceItemFiles, setSettings } from '../services/library';
import { db } from '../services/database';

export type DemoKind = 'game' | 'horror' | 'learn' | 'tool' | 'physics' | 'music';
const pages = import.meta.glob<string>('./*.html', { query: '?raw', import: 'default' });
/** A demo that is only read when it is added. A missing file is no error: the demo is just skipped. */
const lazy = (file: string) => async () => { const load = pages[`./${file}`]; if (!load) throw new Error(`${file} is missing`); return { default: await load() }; };
type Loader = string | (() => Promise<{ default: string }>);
/** The catalogue of the Demos page. The big and the new demos are only downloaded when they are added. */
export const DEMOS: Array<{ file: string; title: string; kind: DemoKind; en: string; de: string; html: Loader }> = [
  { file: 'night-pursuit.html', title: 'Night Pursuit', kind: 'game', en: 'Open world driving in 3D: three towns, heists, police, taxi jobs, races, a car dealer, planes, a helicopter and a boat.', de: '3D-Open-World: drei Städte, Überfälle, Polizei, Taxi-Jobs, Rennen, Autohaus, Flugzeug, Hubschrauber und Boot.', html: lazy('night-pursuit.html') },
  { file: 'summit-line.html', title: 'Summit Line', kind: 'game', en: 'Downhill mountain biking on ten trails with real riding physics, a bike shop and difficulty levels.', de: 'Mountainbike-Abfahrt auf zehn Strecken mit echter Fahrphysik, Bike-Shop und Schwierigkeitsstufen.', html: lazy('summit-line.html') },
  { file: 'hollow-hall.html', title: 'Hollow Hall', kind: 'horror', en: 'Horror: find three keys in a dark house with a flashlight. Something hears every step you take.', de: 'Horror: Finde drei Schlüssel in einem dunklen Haus mit der Taschenlampe. Etwas hört jeden deiner Schritte.', html: lazy('hollow-hall.html') },
  { file: 'neon-drift.html', title: 'Neon Drift', kind: 'game', en: 'An arcade driving game with neon lights.', de: 'Ein Arcade-Fahrspiel mit Neonlicht.', html: neonDrift },
  { file: 'neon-serpent.html', title: 'Neon Serpent', kind: 'game', en: 'A glowing snake that grows. Portals, speed levels and a high score.', de: 'Eine leuchtende Schlange, die wächst. Portale, Tempostufen und Highscore.', html: lazy('neon-serpent.html') },
  { file: 'stack-rush.html', title: 'Stack Rush', kind: 'game', en: 'Drop falling blocks into clean rows. Tilt-free, fast and on every screen.', de: 'Lass Blöcke fallen und schließe saubere Reihen. Schnell und auf jedem Bildschirm.', html: lazy('stack-rush.html') },
  { file: 'brick-echo.html', title: 'Brick Echo', kind: 'game', en: 'Break the bricks with a bouncing ball, catch power-ups and clear twelve levels.', de: 'Zerstöre Steine mit dem Ball, fang Power-ups und schaffe zwölf Level.', html: lazy('brick-echo.html') },
  { file: 'memory-match.html', title: 'Memory Match', kind: 'game', en: 'Find the pairs of symbols. Three board sizes and your best number of moves.', de: 'Finde die Symbolpaare. Drei Spielfeldgrößen und deine beste Zugzahl.', html: lazy('memory-match.html') },
  { file: 'pendulum-lab.html', title: 'Pendulum Lab', kind: 'physics', en: 'Single, double and triple pendulums with trails, chaos, energy and an AI that swings them upright.', de: 'Ein-, Doppel- und Dreifachpendel mit Spuren, Chaos, Energie und einer KI, die sie aufrichtet.', html: pendulum },
  { file: 'gravity-lab.html', title: 'Gravity Lab', kind: 'physics', en: 'Planets and orbits you can throw around.', de: 'Planeten und Umlaufbahnen zum Ausprobieren.', html: gravity },
  { file: 'wave-lab.html', title: 'Wave Lab', kind: 'physics', en: 'Mix sine waves, see interference and hear them. Includes beats and standing waves.', de: 'Mische Sinuswellen, sieh Interferenz und hör sie. Mit Schwebungen und stehenden Wellen.', html: lazy('wave-lab.html') },
  { file: 'fractal-explorer.html', title: 'Fractal Explorer', kind: 'tool', en: 'Zoom into the Mandelbrot and Julia sets with smooth colours. Works with touch.', de: 'Zoome in die Mandelbrot- und Julia-Menge mit weichen Farben. Funktioniert per Touch.', html: lazy('fractal-explorer.html') },
  { file: 'maze-lab.html', title: 'Maze Lab', kind: 'tool', en: 'Watch three maze algorithms build a maze and two solvers find the way out.', de: 'Sieh drei Algorithmen ein Labyrinth bauen und zwei Löser den Ausgang finden.', html: lazy('maze-lab.html') },
  { file: 'sorting-visualizer.html', title: 'Sorting Visualizer', kind: 'tool', en: 'See how sorting algorithms work.', de: 'Sieh, wie Sortieralgorithmen arbeiten.', html: sorting },
  { file: 'pixel-palette.html', title: 'Pixel Palette', kind: 'tool', en: 'A small palette and pixel art tool.', de: 'Ein kleines Farbpaletten- und Pixelart-Werkzeug.', html: palette },
  { file: 'pomodoro-focus.html', title: 'Pomodoro Focus', kind: 'tool', en: 'A focus timer with breaks.', de: 'Ein Fokus-Timer mit Pausen.', html: pomodoro },
  { file: 'sand-studio.html', title: 'Sand Studio', kind: 'tool', en: 'A falling sand sandbox.', de: 'Eine Fallsand-Sandbox.', html: sand },
  { file: 'beat-studio.html', title: 'Beat Studio', kind: 'music', en: 'Make beats in the browser.', de: 'Mach Beats im Browser.', html: beat },
  { file: 'bastion-defense.html', title: 'Bastion Defense', kind: 'game', en: 'Tower defense: build arrow, cannon, frost and laser towers, upgrade them and survive 30 waves on three maps.', de: 'Tower-Defense: Baue Pfeil-, Kanonen-, Frost- und Laserturm, verbessere sie und überstehe 30 Wellen auf drei Karten.', html: lazy('bastion-defense.html') },
  { file: 'star-run.html', title: 'Star Run', kind: 'game', en: 'A space shooter with enemy formations, weapon upgrades, shields, bombs and two bosses.', de: 'Ein Weltraum-Shooter mit Gegnerformationen, Waffen-Upgrades, Schilden, Bomben und zwei Bossen.', html: lazy('star-run.html') },
  { file: 'tile-merge.html', title: 'Tile Merge', kind: 'game', en: 'Slide and merge tiles to reach 2048. Board sizes, undo and an AI hint.', de: 'Schiebe und verbinde Kacheln bis 2048. Spielfeldgrößen, Rückgängig und KI-Tipp.', html: lazy('tile-merge.html') },
  { file: 'mine-sweep.html', title: 'Mine Sweep', kind: 'game', en: 'Minesweeper with chording, flags, three difficulties, best times and a solver hint.', de: 'Minesweeper mit Akkord-Klick, Flaggen, drei Stufen, Bestzeiten und Löser-Tipp.', html: lazy('mine-sweep.html') },
  { file: 'rocket-lander.html', title: 'Rocket Lander', kind: 'physics', en: 'Land a rocket softly on the Moon, Mars or a stormy world, or train an AI that learns to land it.', de: 'Lande eine Rakete weich auf Mond, Mars oder Sturmwelt mit echtem Schub, Treibstoff und Wind.', html: lazy('rocket-lander.html') },
  { file: 'boids-flock.html', title: 'Boids Flock', kind: 'physics', en: 'Hundreds of birds or fish form living flocks from three simple rules. Add predators and food.', de: 'Hunderte Vögel oder Fische bilden aus drei einfachen Regeln lebendige Schwärme. Mit Raubtieren und Futter.', html: lazy('boids-flock.html') },
  { file: 'life-studio.html', title: 'Life Studio', kind: 'tool', en: 'The Game of Life and other automata with a pattern library, zoom, rules and a population graph.', de: 'Das Spiel des Lebens und andere Automaten mit Musterbibliothek, Zoom, Regeln und Populationsgraph.', html: lazy('life-studio.html') },
  { file: 'spiro-studio.html', title: 'Spiro Studio', kind: 'tool', en: 'Layered spirographs, Lissajous figures, roses and harmonographs with palettes and PNG export.', de: 'Spirographen, Lissajous-Figuren, Rosen und Harmonographen in Ebenen mit Paletten und PNG-Export.', html: lazy('spiro-studio.html') },
  { file: 'path-lab.html', title: 'Path Lab', kind: 'tool', en: 'Watch A*, Dijkstra, BFS, DFS and greedy search find paths through walls and mud, or race them all.', de: 'Sieh A*, Dijkstra, BFS, DFS und Greedy-Suche Wege durch Wände und Schlamm finden, oder lass sie alle antreten.', html: lazy('path-lab.html') },
  { file: 'type-storm.html', title: 'Type Storm', kind: 'learn', en: 'Learn to type: words fall from a storm and lightning clears them. English, German and code words.', de: 'Tippen lernen: Wörter fallen aus dem Sturm und Blitze löschen sie. Englisch, Deutsch und Code-Wörter.', html: lazy('type-storm.html') },
  { file: 'synth-keys.html', title: 'Synth Keys', kind: 'music', en: 'A playable synthesizer with filter, envelope, arpeggiator, delay, loop recorder and live scope.', de: 'Ein spielbarer Synthesizer mit Filter, Hüllkurve, Arpeggiator, Delay, Loop-Recorder und Live-Oszilloskop.', html: lazy('synth-keys.html') },
  { file: 'handwriting-studio.html', title: 'Handwriting Studio', kind: 'tool', en: 'Write the alphabet once, paste any text and get it back in your own handwriting. Copy as image or save as PNG.', de: 'Schreibe das Alphabet einmal, füge beliebigen Text ein und erhalte ihn in deiner eigenen Handschrift. Als Bild kopieren oder als PNG speichern.', html: lazy('handwriting-studio.html') },
  { file: 'element-quiz.html', title: 'Element Quiz', kind: 'learn', en: 'Learn the periodic table: find elements by symbol, number and group.', de: 'Lerne das Periodensystem: Finde Elemente nach Symbol, Ordnungszahl und Gruppe.', html: lazy('element-quiz.html') },
  { file: 'ableitungen-verstehen.html', title: 'Ableitungen verstehen', kind: 'learn', en: 'A study sheet on derivatives.', de: 'Ein Lernblatt zu Ableitungen.', html: ableitungen },
  { file: 'photosynthese-quiz.html', title: 'Photosynthese Quiz', kind: 'learn', en: 'A quiz about photosynthesis.', de: 'Ein Quiz zur Photosynthese.', html: photosynthese },
  { file: 'franzoesische-revolution.html', title: 'Französische Revolution', kind: 'learn', en: 'A presentation about the French Revolution.', de: 'Eine Präsentation zur Französischen Revolution.', html: revolution },
];
export const DEMO_FILES = DEMOS.map(({ file, html }) => ({ file, html }));

const KEY = 'demo-item-ids';
const COVER = 'cover.svg';
const covers = import.meta.glob<string>('./covers/*.svg', { query: '?raw', import: 'default' });
/** Cover pictures are named after the demo's source file, which differs from its library name in one case. */
const coverFor = (file: string) => covers[`./covers/${file.replace('ableitungen-verstehen', 'ableitungen').replace('.html', '.svg')}`]?.();

/** Files of the demos that are in the library right now. */
export async function installedDemos(): Promise<Set<string>> {
  const ids = await getSettings<string[]>(KEY, []);
  const items = (await db.items.bulkGet(ids)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  return new Set(items.map(item => item.originalFilename));
}

export async function demosEnabled(): Promise<boolean> {
  return (await installedDemos()).size > 0;
}

/** Adds one demo, or brings the installed copy up to date. Resolves with true when it was added new. */
let queue: Promise<unknown> = Promise.resolve();
/** One at a time: two overlapping runs (a double start) would each add the same demo. */
export function installDemo(file: string): Promise<boolean> {
  const run = queue.then(() => installDemoNow(file));
  queue = run.catch(() => undefined);
  return run;
}
async function installDemoNow(file: string): Promise<boolean> {
  const demo = DEMOS.find(d => d.file === file);
  if (!demo) return false;
  const existing = await getSettings<string[]>(KEY, []);
  const items = (await db.items.bulkGet(existing)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const current = items.find(item => item.originalFilename === file);
  // A large demo may not be downloaded yet when there is no internet: leave it for next time.
  const html = typeof demo.html === 'string' ? demo.html : await demo.html().then(module => module.default, error => { console.warn('[Safari test] Demo download failed:', file, error); return null; });
  if (!html) return false;
  const [preview] = await analyzeFiles([new File([html], file, { type: 'text/html' })]);
  if (!preview) return false;
  const art = await coverFor(file)?.catch(() => undefined);
  if (art) {
    const blob = new Blob([art], { type: 'image/svg+xml' });
    preview.files.push({ path: COVER, blob, mimeType: blob.type, size: blob.size, contentHash: '' });
    preview.storageSize += blob.size;
    if (preview.manifest) preview.manifest.cover = COVER;
  }
  if (current) {
    // Refresh demos whose code changed in a newer LocalDeck version; the user's favorites and collections stay.
    const entry = await db.assets.where('[itemId+normalizedPath]').equals([current.id, current.entryFile]).first();
    const cover = await db.assets.where('[itemId+normalizedPath]').equals([current.id, COVER]).first();
    const newArt = Boolean(art) && !hasPhotoCover(current) && (!cover || await cover.blob.text() !== art);
    if (entry && (newArt || await entry.blob.text() !== html)) await replaceItemFiles(current.id, preview);
    return false;
  }
  const item = await createItem(preview);
  await setSettings(KEY, [...items.map(i => i.id), item.id]);
  return true;
}

/** Adds every demo that is not already in the library. Resolves with the number added. */
const ALL = 'demo-all';
const FIRST_THIRTEEN = ['night-pursuit', 'summit-line', 'neon-drift', 'pendulum-lab', 'gravity-lab', 'sorting-visualizer', 'pixel-palette', 'pomodoro-focus', 'sand-studio', 'beat-studio', 'ableitungen-verstehen', 'photosynthese-quiz', 'franzoesische-revolution'].map(n => `${n}.html`);

export async function installDemos(): Promise<number> {
  await setSettings(ALL, true);
  let added = 0;
  for (const demo of DEMOS) if (await installDemo(demo.file)) added++;
  return added;
}

/** Keeps the installed demos up to date. Safe to call on every start. Adds nothing new. */
export function syncDemos(): Promise<void> {
  const run = queue.then(syncNow);
  queue = run.catch(() => undefined);
  return run;
}
async function syncNow(): Promise<void> {
  const have = await installedDemos();
  // everyone who has all the demos of the first release gets the new ones too, as the switch in Settings promises
  let all = await getSettings<boolean | null>(ALL, null);
  if (all === null && FIRST_THIRTEEN.every(file => have.has(file))) { all = true; await setSettings(ALL, true); }
  for (const file of have) await installDemoNow(file);
  if (all) for (const demo of DEMOS) if (!have.has(demo.file)) await installDemoNow(demo.file);
  await removeDoubles();
}

/** Earlier versions could add a demo twice; keep the one that is tracked and drop the copies. */
async function removeDoubles(): Promise<void> {
  const tracked = new Set(await getSettings<string[]>(KEY, []));
  const ids = [...tracked];
  for (const demo of DEMOS) {
    const same = await db.items.filter(item => item.originalFilename === demo.file).toArray();
    if (same.length < 2) continue;
    const keep = same.find(item => tracked.has(item.id)) ?? same[0];
    for (const item of same) if (item !== keep) { await deleteItem(item.id); tracked.delete(item.id); }
    if (!tracked.has(keep.id)) { ids.push(keep.id); tracked.add(keep.id); }
  }
  await setSettings(KEY, ids.filter(id => tracked.has(id)));
}

/** Removes one demo again. Projects the user imported stay. */
export async function removeDemo(file: string): Promise<void> {
  await setSettings(ALL, false);
  const ids = await getSettings<string[]>(KEY, []);
  const items = (await db.items.bulkGet(ids)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const item = items.find(i => i.originalFilename === file);
  if (item) await deleteItem(item.id);
  await setSettings(KEY, items.filter(i => i !== item).map(i => i.id));
}

/** Removes the demo projects that were added by installDemos. Projects the user imported stay. */
export async function removeDemos(): Promise<number> {
  await setSettings(ALL, false);
  const ids = await getSettings<string[]>(KEY, []);
  let removed = 0;
  for (const id of ids) { if (await db.items.get(id)) { await deleteItem(id); removed++; } }
  await setSettings(KEY, []);
  return removed;
}

/** The cover picture (SVG text) of a demo, or undefined. */
export const demoCover = (file: string): Promise<string | undefined> => Promise.resolve(coverFor(file)).catch(() => undefined);
