/* Builds each game into one self-contained HTML file in src/demos, with three.js inside, so it runs offline.
   Run after changing something in games/: npm run games */
import { rolldown } from 'rolldown';
import { readFile, writeFile } from 'node:fs/promises';

export async function bundle(entry) {
  const build = await rolldown({ input: entry, logLevel: 'warn', treeshake: true });
  const { output } = await build.generate({ format: 'iife', minify: true });
  await build.close();
  return output[0].code;
}

const GAMES = { downhill: 'summit-line.html', horizon: 'night-pursuit.html' };
// games/chase is the older Night Pursuit source and is no longer built; games/horizon is the current one (licenses already inside game.js)
if (/games[\\/]build\.mjs$/.test(process.argv[1] ?? '')) {
  const only = process.argv.slice(2);
  // the MIT license of three.js goes with every copy
  const notice = `/*! three.js\n${(await readFile('node_modules/three/LICENSE', 'utf8')).replace(/\r\n/g, '\n').trim()}\n*/`;
  // Rapier (Apache-2.0) is only inside the games that simulate with it
  const physics = `/*! Rapier, Copyright Dimforge\n${(await readFile('node_modules/@dimforge/rapier3d-compat/LICENSE', 'utf8')).replace(/\r\n/g, '\n').trim()}\n*/`;
  for (const [name, file] of Object.entries(GAMES)) {
    if (only.length && !only.includes(name)) continue;
    const [page, css, code] = await Promise.all([
      readFile(`games/${name}/index.html`, 'utf8'), readFile('games/shared/ui.css', 'utf8'), bundle(`games/${name}/${name === 'horizon' ? 'game' : 'main'}.js`),
    ]);
    const html = page.replace('/*CSS*/', () => css).replace('/*SCRIPT*/', () => `${name === 'horizon' ? '' : `${notice}\n`}${code.includes('wbindgen') && name !== 'horizon' ? `${physics}\n` : ''}${code.replace(/<\/script/gi, '<\\/script')}`);
    await writeFile(`src/demos/${file}`, html);
    console.log(file, Math.round(html.length / 1024), 'KB');
  }
}
