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

/** The 3D games are large (three.js inside), so their code is only loaded when demos are added. */
export const DEMO_FILES: Array<{ file: string; html: string | (() => Promise<{ default: string }>) }> = [
  { file: 'neon-drift.html', html: neonDrift },
  { file: 'ableitungen-verstehen.html', html: ableitungen },
  { file: 'photosynthese-quiz.html', html: photosynthese },
  { file: 'pendulum-lab.html', html: pendulum },
  { file: 'pixel-palette.html', html: palette },
  { file: 'franzoesische-revolution.html', html: revolution },
  { file: 'pomodoro-focus.html', html: pomodoro },
  { file: 'sorting-visualizer.html', html: sorting },
  { file: 'gravity-lab.html', html: gravity },
  { file: 'sand-studio.html', html: sand },
  { file: 'beat-studio.html', html: beat },
  { file: 'night-pursuit.html', html: () => import('./night-pursuit.html?raw') },
  { file: 'summit-line.html', html: () => import('./summit-line.html?raw') },
];

const KEY = 'demo-item-ids';
const COVER = 'cover.svg';
const covers = import.meta.glob<string>('./covers/*.svg', { query: '?raw', import: 'default' });
/** Cover pictures are named after the demo's source file, which differs from its library name in one case. */
const coverFor = (file: string) => covers[`./covers/${file.replace('ableitungen-verstehen', 'ableitungen').replace('.html', '.svg')}`]?.();

export async function demosEnabled(): Promise<boolean> {
  const ids = await getSettings<string[]>(KEY, []);
  return ids.length > 0;
}

/** Adds every demo that is not already in the library. Resolves with the number added. */
export async function installDemos(): Promise<number> {
  const existing = await getSettings<string[]>(KEY, []);
  const items = (await db.items.bulkGet(existing)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const byFile = new Map(items.map(item => [item.originalFilename, item]));
  const ids = items.map(item => item.id);
  let added = 0;
  for (const demo of DEMO_FILES) {
    // A large demo may not be downloaded yet when there is no internet: leave it for next time.
    const html = typeof demo.html === 'string' ? demo.html : await demo.html().then(module => module.default, () => null);
    if (!html) continue;
    const [preview] = await analyzeFiles([new File([html], demo.file, { type: 'text/html' })]);
    if (!preview) continue;
    const art = await coverFor(demo.file)?.catch(() => undefined);
    if (art) {
      const blob = new Blob([art], { type: 'image/svg+xml' });
      preview.files.push({ path: COVER, blob, mimeType: blob.type, size: blob.size, contentHash: '' });
      preview.storageSize += blob.size;
      if (preview.manifest) preview.manifest.cover = COVER;
    }
    const current = byFile.get(demo.file);
    if (current) {
      // Refresh demos whose code changed in a newer LocalDeck version; the user's favorites and collections stay.
      const entry = await db.assets.where('[itemId+normalizedPath]').equals([current.id, current.entryFile]).first();
      const cover = await db.assets.where('[itemId+normalizedPath]').equals([current.id, COVER]).first();
      const newArt = Boolean(art) && !hasPhotoCover(current) && (!cover || await cover.blob.text() !== art);
      if (entry && (newArt || await entry.blob.text() !== html)) await replaceItemFiles(current.id, preview);
      continue;
    }
    const item = await createItem(preview);
    ids.push(item.id);
    added++;
  }
  await setSettings(KEY, ids);
  return added;
}

/** Keeps installed demos up to date. Safe to call on every start. */
export async function syncDemos(): Promise<void> {
  if (await demosEnabled()) await installDemos();
}

/** Removes the demo projects that were added by installDemos. Projects the user imported stay. */
export async function removeDemos(): Promise<number> {
  const ids = await getSettings<string[]>(KEY, []);
  let removed = 0;
  for (const id of ids) { if (await db.items.get(id)) { await deleteItem(id); removed++; } }
  await setSettings(KEY, []);
  return removed;
}
