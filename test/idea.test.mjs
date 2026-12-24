import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse, setMeta, slugify, split, toggleStep } from '../src/idea.js';
import { autoroute } from '../src/route.js';
import { unfence } from '../src/ai.js';
import { fromB64, toB64 } from '../src/store.js';

const RAW = '---\ntitle: A: b\ntags: [X, "Y"]\nstatus: planned\n---\n\n## R\n\n```\n- [ ] not a step\n```\n- [ ] one\n- [x] two\n';
test('reads front matter and steps, skipping code blocks', () => {
  const i = parse('a', RAW);
  assert.equal(i.title, 'A: b'); assert.deepEqual(i.tags, ['X', 'Y']); assert.equal(i.total, 2); assert.equal(i.done, 1); assert.equal(i.next, 'one');
});
test('ticking a step changes one character and back again', () => {
  const t = toggleStep(RAW, 0);
  assert.match(t, /- \[x\] one/); assert.match(t, /- \[ \] not a step/); assert.equal(toggleStep(t, 0), RAW);
});
test('a typed value cannot add front matter lines', () => assert.equal(split(setMeta(RAW, { reason: 'x\nstatus: done' })).meta.status, 'planned'));
test('changing the status keeps the body', () => { for (const f of fs.readdirSync('ideas')) { const r = fs.readFileSync(`ideas/${f}`, 'utf8'); assert.equal(split(setMeta(r, { status: 'done' })).body.trim(), split(r).body.trim()); } });
test('slugs are unique', () => { assert.equal(slugify('Hi, there!'), 'hi-there'); assert.equal(slugify('Hi there', ['hi-there']), 'hi-there-2'); assert.equal(slugify('!!!'), 'idea'); });
test('text survives base64', () => assert.equal(fromB64(toB64('فكرة 💡 é')), 'فكرة 💡 é'));
test('pulls an idea file out of a chatty answer', () => { for (const t of ['```markdown\n---\ntitle: Q\n---\n\nhi\n```', 'Sure!\n\n---\ntitle: Q\n---\n\nhi', 'Here:\n```md\n---\ntitle: Q\n---\n\nhi\n```']) assert.equal(split(unfence(t)).meta.title, 'Q', t); });
test('traces reach every pad without crossing another pad', () => {
  const pads = Array.from({ length: 24 }, (_, i) => { const r = 8.6 * Math.sqrt(i + 1.7), a = i * 2.39996 + 0.35; return { x: Math.round(Math.cos(a) * r), z: Math.round(Math.sin(a) * r) }; });
  autoroute({ x: 0, z: 0 }, pads).forEach((p, n) => {
    assert.deepEqual(p.at(-1), pads[n]);
    for (let i = 1; i < p.length; i++) { const dx = Math.abs(p[i].x - p[i - 1].x), dz = Math.abs(p[i].z - p[i - 1].z); assert.ok(!dx || !dz || dx === dz);
      for (let k = 0; k <= 20; k++) { const x = p[i - 1].x + ((p[i].x - p[i - 1].x) * k) / 20, z = p[i - 1].z + ((p[i].z - p[i - 1].z) * k) / 20; pads.forEach((q, m) => m !== n && assert.ok(Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) >= 3.5, `trace ${n} crosses pad ${m}`)); } }
  });
});
