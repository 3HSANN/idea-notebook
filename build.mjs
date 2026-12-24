// Builds the site into dist/. Ideas and screenshots are plain files; see README.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as esbuild from 'esbuild';
import { split, parseTags } from './src/idea.js';

const SITE_NAME = 'Idea Board';
const REPO = process.env.GITHUB_REPOSITORY || '3HSANN/idea-notebook';
const OUT = 'dist';
const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const now = new Date().toISOString();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(`${OUT}/ui`, { recursive: true });

const ideas = fs.readdirSync('ideas').filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort().map((f) => {
  const dates = git('log', '--format=%cI', '--', `ideas/${f}`).split('\n').filter(Boolean);
  return { slug: f.slice(0, -3), raw: fs.readFileSync(`ideas/${f}`, 'utf8'), created: dates.at(-1) || now, touched: dates[0] || now };
});

const shots = !fs.existsSync('ui') ? [] : fs.readdirSync('ui').filter((f) => /\.(png|jpe?g|webp|gif|avif)$/i.test(f) && !f.startsWith('_')).sort().map((f) => {
  fs.copyFileSync(`ui/${f}`, `${OUT}/ui/${f}`);
  const stem = f.replace(/\.[^.]+$/, '');
  const side = fs.existsSync(`ui/${stem}.md`) ? split(fs.readFileSync(`ui/${stem}.md`, 'utf8')) : { meta: {}, body: '' };
  return { file: f, title: side.meta.title || stem.replace(/[-_]+/g, ' '), tags: parseTags(side.meta.tags), source: /^https?:\/\//.test(side.meta.source || '') ? side.meta.source : '', body: side.body };
});

// Standalone pages: pages/<name>/ is served at /<name>/
if (fs.existsSync('pages')) for (const d of fs.readdirSync('pages', { withFileTypes: true })) if (d.isDirectory()) fs.cpSync(`pages/${d.name}`, `${OUT}/${d.name}`, { recursive: true });

await esbuild.build({ entryPoints: ['src/main.js', 'src/style.css', 'src/embed.worker.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', outdir: OUT, external: ['https://*'], loader: { '.woff2': 'file' }, assetNames: '[name]', legalComments: 'none' });

const data = { site: SITE_NAME, repo: REPO, branch: 'main', commit: git('log', '-1', '--format=%cI') || now, ideas, shots };
const v = (f) => `${f}?v=${createHash('sha1').update(fs.readFileSync(path.join(OUT, f))).digest('hex').slice(0, 10)}`;
const html = fs.readFileSync('src/index.html', 'utf8')
  .replaceAll('__SITE__', SITE_NAME).replace('__CSS__', v('style.css')).replace('__JS__', v('main.js'))
  .replace('__DATA__', () => JSON.stringify(data).replace(/</g, '\\u003c'));
fs.writeFileSync(`${OUT}/index.html`, html);
console.log(`Built ${ideas.length} ideas and ${shots.length} screenshots into ${OUT}/`);
