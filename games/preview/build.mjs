import { writeFile } from 'node:fs/promises';
import { bundle } from '../build.mjs';
await writeFile('games/preview/index.html', `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><body><script>${await bundle('games/preview/main.js')}</script>`);
