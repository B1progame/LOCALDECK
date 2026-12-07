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
export async function installDemo(file: string): Promise<boolean> {
  const demo = DEMOS.find(d => d.file === file);
  if (!demo) return false;
  const existing = await getSettings<string[]>(KEY, []);
  const items = (await db.items.bulkGet(existing)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const current = items.find(item => item.originalFilename === file);
  // A large demo may not be downloaded yet when there is no internet: leave it for next time.
  const html = typeof demo.html === 'string' ? demo.html : await demo.html().then(module => module.default, () => null);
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
export async function syncDemos(): Promise<void> {
  const have = await installedDemos();
  // everyone who has all the demos of the first release gets the new ones too, as the switch in Settings promises
  let all = await getSettings<boolean | null>(ALL, null);
  if (all === null && FIRST_THIRTEEN.every(file => have.has(file))) { all = true; await setSettings(ALL, true); }
  for (const file of have) await installDemo(file);
  if (all) for (const demo of DEMOS) if (!have.has(demo.file)) await installDemo(demo.file);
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
