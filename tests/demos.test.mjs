import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { analyzeFiles } from '../src/services/importer.ts';

const dir = new URL('../src/demos/', import.meta.url);

test('every demo project imports with its manifest and works offline', async () => {
  const files = (await readdir(dir)).filter(name => name.endsWith('.html'));
  assert.equal(files.length, 13);
  const covers = await readdir(new URL('covers/', dir));
  for (const name of files) assert.ok(covers.includes(name.replace('.html', '.svg')), `${name} has a cover picture`);
  for (const name of files) {
    const html = await readFile(new URL(name, dir), 'utf8');
    const [preview] = await analyzeFiles([new File([html], name, { type: 'text/html' })]);
    assert.ok(preview.manifest, `${name} has an embedded manifest`);
    assert.notEqual(preview.type, 'other', `${name} declares a type`);
    assert.ok(preview.tags.includes('demo'), `${name} is tagged as a demo`);
    assert.ok(preview.description.length > 20, `${name} has a description`);
    assert.equal(preview.report.score, 'likely', `${name} has no remote or missing files: ${preview.report.findings.join(' ')}`);
    // license texts in the built games may name a web page; nothing there is loaded
    assert.doesNotMatch(html.replace(/\/\*![\s\S]*?\*\//g, ''), /https?:\/\/(?!www\.w3\.org)/, `${name} loads nothing from the network`);
  }
});

test('the pendulum AI swings one and two links upright and holds them', async () => {
  const html = await readFile(new URL('pendulum-lab.html', dir), 'utf8');
  const Core = new Function(`${html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]}; return Core;`)();
  for (const links of [1, 2]) {
    const p = { g: 9.8, L: 1, d: 0.05, links }, brain = Core.brain(p);
    brain.think(30000);
    assert.ok(brain.plan, `a swing for ${links} link(s) was found`);
    let state = Core.hanging(p);
    for (let i = 0; i < 12 * 240; i++) state = Core.step(state, brain.act(state, 1 / 240), p, 1 / 240);
    assert.equal(brain.mode, 'hold');
    for (const angle of [2, 4].slice(0, links)) assert.ok(Math.abs(Core.wrap(state[angle] - Math.PI)) < 0.05, `link stands (${links})`);
  }
});
