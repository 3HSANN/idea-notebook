// Reading and editing idea files. An idea is a Markdown file with simple `key: value` front matter.
export const STATUSES = ['seed', 'planned', 'building', 'done', 'shelved'];
export const STATUS_LABEL = { seed: 'Seed', planned: 'Planned', building: 'Powered', done: 'Done', shelved: 'Shelved' };

const FM = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;
const TASK = /^(\s*[-*] \[)([ xX])(\][ \t]*)(.*)$/;
const FENCE = /^\s*(```|~~~)/;

export function split(raw) {
  const m = raw.match(FM);
  const meta = {};
  if (!m) return { meta, body: raw };
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { meta, body: m[2] };
}

export const parseTags = (s = '') =>
  s.trim().replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);

const oneLine = (s) => String(s ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim();

export function join(meta, body) {
  const lines = Object.entries(meta).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}: ${oneLine(v)}`);
  return `---\n${lines.join('\n')}\n---\n\n${body.replace(/^\s+/, '')}`;
}

export function setMeta(raw, patch) {
  const { meta, body } = split(raw);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete meta[k];
    else meta[k] = v;
  }
  return join(meta, body);
}

// Every checkbox outside code blocks, in file order.
export function steps(body) {
  const out = [];
  let fence = false;
  body.split('\n').forEach((line, n) => {
    if (FENCE.test(line)) { fence = !fence; return; }
    const m = !fence && line.match(TASK);
    if (m) out.push({ line: n, done: m[2] !== ' ', text: m[4].trim() });
  });
  return out;
}

export function toggleStep(raw, index) {
  const { body } = split(raw);
  const head = raw.slice(0, raw.length - body.length);
  const lines = body.split('\n');
  const s = steps(body)[index];
  if (!s) return raw;
  lines[s.line] = lines[s.line].replace(TASK, (_, a, x, b, c) => a + (x === ' ' ? 'x' : ' ') + b + c);
  return head + lines.join('\n');
}

export function parse(slug, raw, extra = {}) {
  const { meta, body } = split(raw);
  const st = steps(body);
  const status = STATUSES.includes((meta.status || '').toLowerCase()) ? meta.status.toLowerCase() : 'seed';
  const done = st.filter((s) => s.done).length;
  return {
    slug, raw, body, status, steps: st, done, total: st.length,
    title: meta.title || slug.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()),
    summary: meta.summary || '',
    tags: parseTags(meta.tags),
    link: /^https?:\/\//.test(meta.link || '') ? meta.link : '',
    model: meta.model || '',
    reason: meta.reason || '',
    reviewed: meta.reviewed || '',
    built: status === 'done' ? 1 : st.length ? done / st.length : 0,
    next: st.find((s) => !s.done)?.text || '',
    ...extra,
  };
}

export function slugify(title, taken = []) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'idea';
  let s = base;
  for (let n = 2; taken.includes(s); n++) s = `${base}-${n}`;
  return s;
}

const STOP = new Set('the a an and or of to in on for with your you it is are be that this from as by at can so no not one who what how when which into out own their they them his its if then than will would should could more most each per about does do'.split(' '));
export const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|ies|es|s)$/, ''));

// Word overlap between ideas, weighted so rare words count more. Works offline, with no model.
export function similarity(ideas) {
  const docs = ideas.map((i) => {
    const f = new Map();
    const add = (t, w) => words(t).forEach((x) => f.set(x, (f.get(x) || 0) + w));
    add(i.title, 4); add(i.summary, 2); add(i.tags.join(' '), 4); add(i.body.slice(0, 4000), 0.5);
    return f;
  });
  const df = new Map();
  docs.forEach((d) => d.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
  const vec = docs.map((d) => {
    const v = new Map(); let n = 0;
    d.forEach((c, w) => { const x = (1 + Math.log(1 + c)) * Math.log(1 + ideas.length / df.get(w)); v.set(w, x); n += x * x; });
    n = Math.sqrt(n) || 1;
    v.forEach((x, w) => v.set(w, x / n));
    return v;
  });
  return (a, b) => { let s = 0; vec[a].forEach((x, w) => { s += x * (vec[b].get(w) || 0); }); return s; };
}
