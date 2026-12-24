import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Store } from './store.js';
import { STATUSES, STATUS_LABEL, join, parse, parseTags, setMeta, similarity, slugify, split, toggleStep, words } from './idea.js';
import { PROMPTS, aiName, ask, claudeLink, dot, embed, gist, unfence } from './ai.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
};
const btn = (text, onclick, cls = '') => el('button', { type: 'button', className: cls, onclick }, text);
const md = (s) => DOMPurify.sanitize(marked.parse(s, { gfm: true }), { FORBID_TAGS: ['style', 'form', 'iframe'], FORBID_ATTR: ['style', 'id', 'name'] });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const today = () => new Date().toLocaleDateString('en-CA');
const age = (iso) => { const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const copy = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };

const store = new Store(JSON.parse($('#data').textContent));
let world = null, view = 'hill', open = null, walk = null, vectors = null;
let sort = ['created', 1], statusFilter = '';

/* ---------- toast ---------- */
let toastT;
function toast(text, label, act) {
  clearTimeout(toastT);
  $('#toast').replaceChildren(el('span', {}, text), ...(label ? [btn(label, () => { $('#toast').replaceChildren(); act(); })] : []));
  toastT = setTimeout(() => $('#toast').replaceChildren(), label ? 9000 : 5000);
}
const change = (slug, raw, said) => { const before = store.edits[slug] ? { ...store.edits[slug] } : null; store.put(slug, raw); if (said) toast(said, 'Undo', () => { if (before) store.edits[slug] = before; else delete store.edits[slug]; store.changed({ slug }); }); };

/* ---------- dialogs ---------- */
function dialog(title, build, cls = '') {
  const d = el('dialog', { className: cls }); const back = document.activeElement;
  d.setAttribute('aria-label', title);
  d.append(el('h2', {}, title)); build(d, () => d.close());
  d.addEventListener('close', () => { d.remove(); back?.isConnected && back.focus?.({ preventScroll: true }); });
  document.body.append(d); d.showModal(); return d;
}
const end = (...b) => el('div', { className: 'end' }, ...b);

/* ---------- the one-idea rule ---------- */
function power(slug) {
  const on = store.powered, i = store.get(slug);
  if (!on || on.slug === slug) { change(slug, setMeta(i.raw, { status: 'building', reason: null }), `${i.title} has the battery.`); return; }
  dialog('The battery is taken', (d, close) => {
    const why = el('textarea', { placeholder: 'What would have to change for you to come back to it?' }), err = el('p', { className: 'err', role: 'alert' });
    const give = () => { store.put(slug, setMeta(store.get(slug).raw, { status: 'building', reason: null })); close(); toast(`${i.title} has the battery.`); };
    d.append(
      el('p', {}, el('b', {}, on.title), on.total > on.done ? ` is running, with ${plural(on.total - on.done, 'step')} left.` : ' is running.', on.next ? ` Next up: ${on.next}` : ''),
      el('p', {}, 'Finish it, or shelve it and write down why. Then the battery is free.'),
      el('label', { className: 'field short' }, 'Reason for shelving it', why), err,
      end(btn('Keep going with it', () => { close(); show(on.slug); }, 'go'),
        btn('It is done', () => { store.put(on.slug, setMeta(on.raw, { status: 'done' })); give(); }),
        btn('Shelve it and switch', () => { if (!why.value.trim()) { err.textContent = 'Write a reason first. One line is enough.'; why.focus(); return; } store.put(on.slug, setMeta(on.raw, { status: 'shelved', reason: why.value })); give(); })));
  });
}
function shelve(slug, then) {
  const i = store.get(slug);
  dialog(`Shelve ${i.title}?`, (d, close) => {
    const why = el('textarea', { placeholder: 'No time this semester, someone already built it, lost interest' }), err = el('p', { className: 'err', role: 'alert' });
    d.append(el('p', {}, 'It stays on the hill, switched off, with your reason attached.'), el('label', { className: 'field short' }, 'Reason', why), err,
      end(btn('Cancel', close), btn('Shelve', () => { if (!why.value.trim()) { err.textContent = 'Write a reason first. One line is enough.'; why.focus(); return; } close(); change(slug, setMeta(i.raw, { status: 'shelved', reason: why.value }), 'Shelved.'); then?.(); }, 'go')));
  });
}
function setStatus(slug, s) {
  const i = store.get(slug);
  if (s === i.status) return;
  if (s === 'building') power(slug); else if (s === 'shelved') shelve(slug); else change(slug, setMeta(i.raw, { status: s, reason: null }), `Marked as ${STATUS_LABEL[s].toLowerCase()}.`);
  renderSheet();
}
function tick(slug, n) {
  store.put(slug, toggleStep(store.get(slug).raw, n));
  const i = store.get(slug);
  if (i.total && i.done === i.total && i.status !== 'done') toast('Every step is ticked.', 'Mark as done', () => change(slug, setMeta(store.get(slug).raw, { status: 'done' })));
}

/* ---------- editor, for new ideas and existing ones ---------- */
const BODY = '## Why this is interesting\n\n\n\n## Smallest version worth using\n\n\n\n## Roadmap\n\n- [ ] First step, doable in one evening\n';
function editor({ slug, raw, title = 'New idea' }) {
  dialog(title, (d, close) => {
    const s = split(raw), was = parse(slug || 'new', raw);
    const f = { title: el('input', { value: s.meta.title || '', required: true }), summary: el('input', { value: s.meta.summary || '' }), tags: el('input', { value: was.tags.join(', '), placeholder: 'ML, Hardware' }), body: el('textarea', { value: s.body.trim() || BODY }) };
    const err = el('p', { className: 'err', role: 'alert' }), dupe = el('p', { className: 'dupe', hidden: true });
    const make = () => join({ ...s.meta, title: f.title.value.trim(), summary: f.summary.value.trim(), tags: parseTags(f.tags.value).length ? `[${parseTags(f.tags.value).join(', ')}]` : '', status: s.meta.status || 'seed' }, `${f.body.value.trim()}\n`);
    const fill = (text) => { const n = split(text); if (!n.meta.title) throw new Error('That answer was not an idea file. Try again.'); f.title.value = n.meta.title; f.summary.value = n.meta.summary || ''; f.tags.value = parseTags(n.meta.tags).join(', '); f.body.value = n.body.trim(); check(); };
    let t; const check = () => { clearTimeout(t); t = setTimeout(async () => {
      if (slug) return;
      const me = parse('~new', make()), all = store.ideas; let best;
      if (vectors) { try { const [v] = await embed([gist(me)]); best = all.map((i) => [i, dot(v, vectors.get(i.slug) || v.map(() => 0))]).sort((a, b) => b[1] - a[1])[0]; if (best?.[1] < 0.55) best = null; } catch { best = null; } }
      else { const sim = similarity([...all, me]); best = all.map((i, n) => [i, sim(n, all.length)]).sort((a, b) => b[1] - a[1])[0]; if (best?.[1] < 0.12) best = null; }
      dupe.hidden = !best; if (best) dupe.replaceChildren('This looks close to ', el('b', {}, best[0].title), '. You could add to that one instead. ', btn('Open it', () => { close(); show(best[0].slug); }, 'quiet'));
    }, 350); };
    f.title.oninput = f.summary.oninput = check; check();
    // Pasting a whole idea file (from Claude, say) fills every field.
    f.body.addEventListener('paste', (e) => { const x = unfence(e.clipboardData.getData('text')); if (/^---\s*\n[\s\S]*?title:/.test(x)) { e.preventDefault(); try { fill(x); } catch {} } });
    const ai = aiName(store.conf), prompt = () => PROMPTS.shape(`${f.title.value}\n${f.summary.value}\n\n${f.body.value === BODY.trim() ? '' : f.body.value}`);
    const shape = ai
      ? btn(`Write it up with ${ai}`, async (e) => { const b = e.target, keep = { ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])) }; b.disabled = true; b.textContent = 'Writing...'; err.textContent = ''; try { fill(unfence(await ask(store.conf, ...prompt()))); b.textContent = 'Put my version back'; b.disabled = false; b.onclick = null; const n = btn('Put my version back', () => { for (const k in keep) f[k].value = keep[k]; n.replaceWith(shape); shape.textContent = `Write it up with ${ai}`; }); b.replaceWith(n); } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = `Write it up with ${ai}`; } })
      : btn('Write it up in Claude', () => { window.open(claudeLink(prompt()), '_blank', 'noopener'); toast('Paste the answer into the notes box and it fills in the form.'); });
    const save = () => {
      if (!f.title.value.trim()) { err.textContent = 'Give it a title first.'; f.title.focus(); return; }
      const isNew = !slug, id = slug || slugify(f.title.value, store.ideas.map((i) => i.slug).concat(store.data.ideas.map((i) => i.slug)));
      const out = make(); close(); store.put(id, out); $('#thought').value = '';
      if (isNew) { setView('hill'); show(id); const on = store.powered; toast(on && on.slug !== id ? `Added as a seed. ${on.title} still has the battery.` : 'Added as a seed.'); }
    };
    d.append(dupe, el('label', { className: 'field' }, 'Title', f.title), el('label', { className: 'field' }, 'Summary', f.summary), el('label', { className: 'field' }, 'Tags, separated by commas', f.tags),
      el('label', { className: 'field' }, 'Notes', f.body, el('small', {}, 'Markdown. A line that starts with "- [ ]" is a step, and steps are what turn the model solid.')), err,
      end(shape, btn('Cancel', close), btn(slug ? 'Save' : 'Add to the hill', save, 'go')));
  });
}

/* ---------- the sheet: one idea ---------- */
const near = (i) => {
  const all = store.ideas, me = all.findIndex((x) => x.slug === i.slug), sim = similarity(all), v = vectors?.get(i.slug);
  return all.map((x, n) => [x, v && vectors.get(x.slug) ? dot(v, vectors.get(x.slug)) : sim(me, n)]).filter(([x]) => x.slug !== i.slug).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x]) => x);
};
let answers = {};
function show(slug, opt = {}) {
  if (!store.get(slug)) return;
  if (walk && !opt.walking) walk = null;
  const fresh = open !== slug; open = slug;
  document.body.classList.add('reading'); $('#sheet').hidden = false;
  if (fresh) $('#sheet').scrollTop = 0;
  renderSheet(); world?.open(slug); shift(); hash();
  if (fresh) $('#sheet').focus({ preventScroll: true });
}
function closeSheet() {
  if (!open) return; const was = open; open = null; walk = null;
  document.body.classList.remove('reading'); $('#sheet').hidden = true; shift(); world?.home(); hash();
  world?.items.get(was)?.label.focus({ preventScroll: true });
}
function shift() { if (!world) return; const n = innerWidth <= 860, s = $('#sheet'); world.setShift(open && !n ? s.offsetWidth / 2 : 0, open && n ? s.offsetHeight / 2 : 0); }

function renderSheet() {
  const s = $('#sheet'), i = open && store.get(open);
  if (!i) { if (open) closeSheet(); return; }
  const keep = s.scrollTop;
  const pick = el('select', { ariaLabel: 'Status', onchange: (e) => { const v = e.target.value; e.target.value = i.status; setStatus(i.slug, v); } }, STATUSES.map((x) => el('option', { value: x, selected: x === i.status }, STATUS_LABEL[x])));
  const kids = [el('div', { className: 'shead' }, el('div', {}, pick), el('div', {}, btn('Edit', () => editor({ slug: i.slug, raw: i.raw, title: 'Edit idea' }), 'quiet'), btn('Close', closeSheet, 'quiet')))];
  if (walk) {
    const n = walk.at + 1 < walk.list.length;
    kids.push(el('div', { className: 'review' }, el('p', {}, `${walk.at + 1} of ${walk.list.length}. Last touched ${age(i.touched)}. `, el('b', {}, 'Is this still worth building?')),
      el('div', { className: 'row' }, btn('Yes, keep it', () => { store.put(i.slug, setMeta(i.raw, { reviewed: today() })); step(); }), btn('Shelve it', () => shelve(i.slug, step)), i.status !== 'building' && btn('Build it now', () => { walk = null; power(i.slug); renderSheet(); }), btn(n ? 'Skip' : 'Finish', step))));
  }
  kids.push(el('h2', { className: 'name' }, i.title), i.summary && el('p', { className: 'lede' }, i.summary), i.tags.length > 0 && el('ul', { className: 'tags', ariaLabel: 'Tags' }, i.tags.map((t) => el('li', {}, t))));
  if (i.status === 'shelved' && i.reason) kids.push(el('p', { className: 'dupe' }, `Shelved: ${i.reason}`));
  if (i.total) {
    kids.push(el('div', {}, `${i.done} of ${i.total} steps done`), el('div', { className: 'meter', ariaHidden: 'true' }, i.steps.map((x) => el('i', { className: x.done ? 'on' : '' }))));
    const n = i.steps.findIndex((x) => !x.done);
    if (n >= 0 && i.status !== 'done') kids.push(el('div', { className: 'next' }, el('small', {}, 'Next step'), el('label', {}, el('input', { type: 'checkbox', onchange: () => tick(i.slug, n) }), el('span', { innerHTML: DOMPurify.sanitize(marked.parseInline(i.steps[n].text)) }))));
  }
  kids.push(el('div', { className: 'row' }, ['seed', 'planned', 'shelved'].includes(i.status) && btn('Give it the battery', () => power(i.slug), 'go'), i.status === 'building' && btn('Mark as done', () => setStatus(i.slug, 'done'), 'go'), i.link && el('a', { className: 'btn', href: i.link, target: '_blank', rel: 'noopener' }, 'Open the project')));

  const prose = el('div', { className: 'prose', innerHTML: md(i.body) }), boxes = [...prose.querySelectorAll('input[type=checkbox]')];
  if (boxes.length === i.total) boxes.forEach((b, n) => {
    const li = b.closest('li'); if (!li) return;
    b.disabled = false; b.setAttribute('aria-label', i.steps[n].text); b.addEventListener('change', () => tick(i.slug, n));
    const p = li.querySelector(':scope > p'); if (p) p.replaceWith(...p.childNodes);
    const rest = el('span'); rest.append(...[...li.childNodes].filter((x) => x !== b)); li.append(b, rest);
    li.classList.add('task'); if (i.steps[n].done) li.classList.add('done');
    li.addEventListener('click', (e) => { if (!e.target.closest('a,input') && !String(getSelection())) b.click(); });
  });
  prose.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  kids.push(prose);

  /* AI */
  const ai = aiName(store.conf), a = answers[i.slug], box = el('div', { className: 'block' }, el('h3', {}, 'Second opinion'));
  if (a?.text) box.append(el('div', { className: 'answer' }, el('div', { className: 'prose', innerHTML: md(a.text) }), end(btn('Discard', () => { delete answers[i.slug]; renderSheet(); }), btn('Add to the notes', () => { delete answers[i.slug]; change(i.slug, `${i.raw.trimEnd()}\n\n## Stress test, ${today()}\n\n${a.text}\n`, 'Added to the notes.'); }, 'go'))));
  else box.append(el('p', { className: 'note' }, 'What would kill this idea, what it assumes, and the cheapest way to find out.'), ai
    ? btn(a?.busy ? `${ai} is reading it...` : `Stress test with ${ai}`, async () => { answers[i.slug] = { busy: true }; renderSheet(); try { answers[i.slug] = { text: unfence(await ask(store.conf, ...PROMPTS.test(i.raw))) }; } catch (x) { answers[i.slug] = { error: x.message }; } if (open === i.slug) renderSheet(); else toast(`Stress test ready: ${i.title}`, 'Open', () => show(i.slug)); })
    : el('a', { className: 'btn', href: claudeLink(PROMPTS.test(i.raw)), target: '_blank', rel: 'noopener' }, 'Stress test in Claude'), a?.error ? el('p', { className: 'err', role: 'alert' }, a.error) : '');
  if (a?.busy) box.querySelector('button').disabled = true;
  kids.push(box);

  const nb = near(i);
  if (nb.length) kids.push(el('div', { className: 'block' }, el('h3', {}, 'Closest ideas'), el('p', { className: 'note' }, 'Splicing asks AI to combine the two into a new idea. Neither original changes.'), nb.map((x) => el('div', { className: 'near' }, btn(x.title, () => show(x.slug), 'quiet'), btn('Splice', (e) => splice(i, x, e.target))))));

  kids.push(el('div', { className: 'block' }, el('dl', { className: 'facts' }, el('dt', {}, 'Added'), el('dd', {}, new Date(i.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })), el('dt', {}, 'Last touched'), el('dd', {}, age(i.touched)), i.reviewed ? [el('dt', {}, 'Reviewed'), el('dd', {}, i.reviewed)] : [], el('dt', {}, 'File'), el('dd', {}, `ideas/${i.slug}.md`, i.pending ? ' (not on GitHub yet)' : '')),
    btn('Delete this idea', () => del(i), 'quiet warn')));
  s.replaceChildren(...kids.filter(Boolean)); s.scrollTop = keep;
}
async function splice(a, b, button) {
  const p = PROMPTS.splice(a.raw, b.raw), ai = aiName(store.conf);
  if (!ai) { window.open(claudeLink(p), '_blank', 'noopener'); toast('Paste the answer into a new idea and it fills in the form.', 'New idea', () => editor({ raw: '' })); return; }
  button.disabled = true; button.textContent = 'Splicing...';
  try { const raw = unfence(await ask(store.conf, ...p)); if (!split(raw).meta.title) throw new Error('That answer was not an idea file. Try again.'); editor({ raw: setMeta(raw, { status: 'seed' }), title: 'Spliced idea' }); } catch (x) { toast(x.message); }
  button.disabled = false; button.textContent = 'Splice';
}
function del(i) {
  dialog(`Delete ${i.title}?`, (d, close) => {
    const err = el('p', { className: 'err', role: 'alert' });
    if (!i.isNew && !store.token) { d.append(el('p', {}, 'Connect GitHub in Settings to delete files from here, or delete the file on GitHub. Shelving keeps the idea and your reason.'), end(btn('Cancel', close), el('a', { className: 'btn', href: store.editUrl(i.slug).replace('/edit/', '/blob/'), target: '_blank', rel: 'noopener' }, 'Open the file on GitHub'))); return; }
    d.append(el('p', {}, i.isNew ? 'It was never saved to GitHub, so it cannot be recovered.' : 'This removes the file from the repo. You can still find it in the git history.'), err,
      end(btn('Cancel', close), btn('Delete', async (e) => { e.target.disabled = true; try { await store.remove(i.slug); close(); closeSheet(); toast('Deleted.'); } catch (x) { err.textContent = x.message; e.target.disabled = false; } }, 'warn')));
  });
}

/* ---------- review ---------- */
function startWalk() {
  const list = store.ideas.filter((i) => !['done', 'shelved'].includes(i.status)).sort((a, b) => Date.parse(a.touched) - Date.parse(b.touched)).map((i) => i.slug);
  if (!list.length) { toast('Nothing to review. Every idea is done or shelved.'); return; }
  walk = { list, at: 0 }; setView('hill'); show(list[0], { walking: true });
}
function step() { walk.at++; if (walk.at < walk.list.length) show(walk.list[walk.at], { walking: true }); else { closeSheet(); toast('Review finished.'); } }

/* ---------- list ---------- */
function renderList() {
  const val = { title: (i) => i.title.toLowerCase(), status: (i) => STATUSES.indexOf(i.status), steps: (i) => i.built, created: (i) => Date.parse(i.created), touched: (i) => Date.parse(i.touched) };
  const all = store.ideas, f = val[sort[0]], found = matches();
  const rows = all.filter((i) => (!statusFilter || i.status === statusFilter) && (!found || found.has(i.slug))).sort((a, b) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0) * sort[1]);
  const th = (k, t) => el('th', { scope: 'col', ariaSort: sort[0] === k ? (sort[1] > 0 ? 'ascending' : 'descending') : null }, btn(sort[0] === k ? `${t} ${sort[1] > 0 ? '↑' : '↓'}` : t, () => { sort = [k, sort[0] === k ? -sort[1] : 1]; renderList(); }));
  $('#list').replaceChildren(el('div', { className: 'wrap' },
    el('div', { className: 'filters' }, ['', ...STATUSES].map((s) => { const b = btn(`${s ? STATUS_LABEL[s] : 'All'} ${all.filter((i) => !s || i.status === s).length}`, () => { statusFilter = s; renderList(); }); b.setAttribute('aria-pressed', statusFilter === s); return b; })),
    rows.length ? el('table', { className: 'parts' }, el('thead', {}, el('tr', {}, th('title', 'Idea'), th('status', 'Status'), th('steps', 'Steps'), th('created', 'Added'), th('touched', 'Last touched'))),
      el('tbody', {}, rows.map((i) => el('tr', { onclick: () => show(i.slug) }, el('td', {}, btn(i.title, () => {}), el('p', {}, i.status === 'shelved' && i.reason ? `Shelved: ${i.reason}` : i.summary)), el('td', {}, el('span', { className: `st ${i.status}` }, STATUS_LABEL[i.status])), el('td', {}, i.total ? `${i.done} of ${i.total}` : 'None'), el('td', {}, age(i.created)), el('td', {}, age(i.touched))))))
      : el('p', {}, found ? 'No idea matches that search.' : 'No ideas with this status.')));
}

/* ---------- screens ---------- */
function renderScreens() {
  const shots = store.data.shots;
  const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', multiple: true, hidden: true, onchange: () => send([...input.files]) });
  const drop = el('div', { className: 'drop' }, el('h2', {}, 'Screens worth stealing from'), el('p', {}, store.token ? 'Drop screenshots here. They go into the ui folder and show up once the site rebuilds, in about a minute.' : 'Collect screenshots of interfaces you like. Connect GitHub in Settings to upload from here, or add images to the ui folder on GitHub.'),
    store.token ? btn('Choose images', () => input.click(), 'go') : el('div', { className: 'row', style: 'justify-content:center' }, btn('Connect GitHub', settings, 'go'), el('a', { className: 'btn', href: `https://github.com/${store.data.repo}/upload/main/ui`, target: '_blank', rel: 'noopener' }, 'Upload on GitHub')), input);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (store.token) send([...e.dataTransfer.files]); else toast('Connect GitHub in Settings to upload from here.'); };
  const send = async (files) => { let n = 0; for (const f of files) { if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(f.name)) { toast(`${f.name} is not an image this page can show.`); continue; } toast(`Uploading ${f.name}`); try { await store.upload(f.name.replace(/[^\w.-]+/g, '-'), await f.arrayBuffer()); n++; } catch (x) { toast(x.message); return; } } if (n) toast(`Uploaded ${plural(n, 'screenshot')}. The site is rebuilding.`); };
  $('#screens').replaceChildren(el('div', { className: 'wrap' }, drop, el('div', { className: 'shots' }, shots.map((s) => el('button', { type: 'button', className: 'shot', onclick: () => shot(s) }, el('img', { src: `ui/${encodeURIComponent(s.file)}`, alt: '', loading: 'lazy' }), el('span', {}, s.title))))));
}
const shot = (s) => dialog(s.title, (d, close) => d.append(el('img', { src: `ui/${encodeURIComponent(s.file)}`, alt: s.title, style: 'max-width:100%;display:block;margin:0 auto 16px' }), el('div', { className: 'prose', innerHTML: md(s.body) }), s.tags.length ? el('p', { className: 'note' }, s.tags.join(', ')) : '', end(s.source && el('a', { className: 'btn', href: s.source, target: '_blank', rel: 'noopener' }, 'Open the source'), btn('Close', close, 'go'))), 'big');

/* ---------- search ---------- */
let byMeaning = null;
function matches() {
  const q = $('#q').value.trim().toLowerCase(); if (!q) return null;
  if (byMeaning?.q === q) return new Set(byMeaning.hits.map((h) => h.slug));
  return new Set(store.ideas.filter((i) => { const t = `${i.title} ${i.summary} ${i.tags.join(' ')} ${STATUS_LABEL[i.status]} ${i.body}`.toLowerCase(); return q.split(/\s+/).every((w) => t.includes(w)); }).map((i) => i.slug));
}
function renderHits(busy) {
  const q = $('#q').value.trim(), box = $('#hits'), m = matches(); box.hidden = !q; world?.setMatches(m); if (view === 'list') renderList(); if (!q) return;
  const smart = byMeaning?.q === q.toLowerCase(), list = smart ? byMeaning.hits.map((h) => store.get(h.slug)).filter(Boolean) : store.ideas.filter((i) => m.has(i.slug));
  box.replaceChildren(...list.map((i) => el('button', { type: 'button', className: 'hit', onclick: () => { box.hidden = true; show(i.slug); } }, el('b', {}, i.title), el('small', {}, i.summary))),
    ...(list.length ? [] : [el('p', { className: 'more', style: 'border:0' }, 'No idea contains those words.')]),
    smart ? el('p', { className: 'more' }, 'Sorted by meaning, closest first.') : el('div', { className: 'more' }, busy ? el('span', {}, busy) : [btn('Search by meaning', meaning), el('p', { style: 'margin:8px 0 0' }, vectors ? 'Finds ideas that say the same thing in other words.' : 'Finds ideas that say the same thing in other words. Downloads a small model once (about 25 MB) and runs it on this device.')]));
}
async function meaning() {
  const q = $('#q').value.trim(); renderHits(vectors ? 'Searching...' : 'Loading the model...');
  try {
    const all = store.ideas, v = await embed([q, ...all.map(gist)], (p) => { if (!vectors) renderHits(`Loading the model, ${p}%`); });
    vectors = new Map(all.map((i, n) => [i.slug, v[n + 1]]));
    const hits = all.map((i, n) => ({ slug: i.slug, s: dot(v[0], v[n + 1]) })).sort((a, b) => b.s - a.s);
    byMeaning = { q: q.toLowerCase(), hits: hits.filter((h, n) => n < 4 && h.s > Math.max(0.12, hits[0].s * 0.6)) }; renderHits(); if (open) renderSheet();
  } catch (x) { renderHits(`The model could not load. ${x.message}`.slice(0, 200)); }
}

/* ---------- saving ---------- */
let saving = false;
async function saveAll() {
  if (saving) return; saving = true; renderDock(); let n = 0;
  try { for (const slug of [...store.pending]) { await store.saveOne(slug); n++; } toast(`Saved ${plural(n, 'change')} to GitHub.`); }
  catch (x) { if (x.conflict) conflict(x); else toast(x.message); }
  saving = false; renderDock();
}
const conflict = (x) => dialog('Two versions of this idea', (d, close) => d.append(el('p', {}, `${x.message} Which version of ${store.get(x.conflict.slug).title} do you want?`), end(btn(x.conflict.theirs == null ? 'Leave it deleted' : 'Use the GitHub version', () => { store.resolve(x.conflict, false); close(); }), btn('Use my version', () => { store.resolve(x.conflict, true); close(); saveAll(); }, 'go'))));
function pendingDialog() {
  dialog('Changes on this device', (d, close) => {
    d.append(el('p', {}, 'These are kept in this browser only. Connect GitHub once and they save with one click.'), ...store.pending.map((slug) => { const i = store.get(slug); return el('div', { className: 'file' }, el('b', {}, i.title), el('div', { className: 'row' }, i.isNew ? el('a', { className: 'btn', href: store.newFileUrl(slug, i.raw), target: '_blank', rel: 'noopener' }, 'Add on GitHub') : btn('Copy and open on GitHub', async () => { const w = window.open('about:blank', '_blank'); const ok = await copy(i.raw); if (w) w.location = store.editUrl(slug); toast(ok ? 'Copied. Paste it over the file and commit.' : 'Could not copy. Open Edit to copy the text yourself.'); }), btn('Discard', (e) => { store.discard(slug); e.target.closest('.file').remove(); if (!store.pending.length) close(); }, 'quiet warn'))); }), end(btn('Close', close), btn('Connect GitHub', () => { close(); settings(); }, 'go')));
  });
}
function renderDock() {
  const on = store.powered, n = store.pending.length;
  $('#power').replaceChildren(on ? el('button', { type: 'button', className: 'chip live', style: 'display:block', onclick: () => show(on.slug) }, el('b', {}, on.title), on.next ? `Next: ${on.next}` : 'All steps done') : el('p', { className: 'chip' }, el('b', {}, 'The battery is free'), 'Open an idea and give it the battery to start building.'));
  $('#pending').replaceChildren(...(n ? [el('button', { type: 'button', className: 'chip', disabled: saving, onclick: store.token ? saveAll : pendingDialog }, saving ? 'Saving...' : store.token ? `Save ${plural(n, 'change')} to GitHub` : `${plural(n, 'change')} on this device`)] : []));
}

/* ---------- settings ---------- */
function settings() {
  dialog('Settings', (d, close) => {
    const c = store.conf, f = { token: el('input', { type: 'password', value: c.token || '', autocomplete: 'off', placeholder: 'github_pat_...' }), ai: el('select', {}, [['', 'None. Open prompts in Claude instead'], ['claude', 'Claude, with an API key'], ['ollama', 'Ollama, on your own machine']].map(([v, t]) => el('option', { value: v, selected: (c.ai || '') === v }, t))), claudeKey: el('input', { type: 'password', value: c.claudeKey || '', autocomplete: 'off', placeholder: 'sk-ant-...' }), claudeModel: el('input', { value: c.claudeModel || 'claude-sonnet-5-6' }), ollamaUrl: el('input', { value: c.ollamaUrl || 'http://localhost:11434' }), ollamaModel: el('input', { value: c.ollamaModel || '', placeholder: 'qwen3:4b' }) };
    const cl = el('div', { className: 'two' }, el('label', { className: 'field' }, 'API key', f.claudeKey), el('label', { className: 'field' }, 'Model', f.claudeModel));
    const ol = el('div', {}, el('div', { className: 'two' }, el('label', { className: 'field' }, 'Address', f.ollamaUrl), el('label', { className: 'field' }, 'Model', f.ollamaModel)), el('p', { className: 'note' }, `Start Ollama with OLLAMA_ORIGINS=${location.origin}. Browsers only allow https addresses or localhost, so a home server needs https in front of it.`));
    const sync = () => { cl.hidden = f.ai.value !== 'claude'; ol.hidden = f.ai.value !== 'ollama'; }; f.ai.onchange = sync; sync();
    const err = el('p', { className: 'err', role: 'alert' });
    d.append(el('h3', { style: 'margin-top:0' }, 'Save to GitHub'), el('p', {}, 'Create a ', el('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'fine-grained token'), ` that can only reach ${store.data.repo.split('/')[1]}, with Contents set to read and write. Then edits, new ideas and screenshots commit straight to the repo.`), el('label', { className: 'field' }, 'GitHub token', f.token),
      el('h3', {}, 'AI for writing and stress tests'), el('label', { className: 'field' }, 'Use', f.ai), cl, ol,
      el('p', { className: 'note' }, 'Keys stay in this browser and go only to the service they belong to. Do not enter them on a shared computer. The repo is public, so anything you save can be read by anyone.'), err,
      end(btn('Cancel', close), btn('Save settings', async (e) => {
        const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.value.trim()])); err.textContent = '';
        if (v.token && v.token !== c.token) { e.target.disabled = true; const old = c.token; store.conf.token = v.token; try { const r = await store.gh(''.concat('contents/ideas?ref=', store.data.branch)); if (!r) throw new Error('This token cannot see the repo. Check that the repo is selected on the token.'); } catch (x) { store.conf.token = old; err.textContent = x.message; e.target.disabled = false; return; } }
        const ok = store.setConf(v); close(); renderDock(); if (open) renderSheet(); if (view === 'screens') renderScreens(); toast(ok ? 'Settings saved.' : 'This browser blocks storage, so settings last until you close the tab.');
      }, 'go')));
  });
}

/* ---------- views, address, keys ---------- */
function setView(v) {
  view = v === 'hill' && !world ? 'list' : v; document.body.dataset.view = view;
  for (const k of ['hill', 'list', 'screens']) $(`#${k}`).hidden = k !== view;
  document.querySelectorAll('[data-view]').forEach((b) => { if (b.tagName === 'BUTTON') { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); } });
  $('#hour').hidden = view !== 'hill'; world?.pause(view !== 'hill');
  if (view === 'list') renderList(); if (view === 'screens') renderScreens(); hash();
}
function hash() { const h = open ? `idea/${open}` : view === 'list' ? 'ideas' : view === 'screens' ? 'ui' : ''; if (location.hash.slice(1) !== h) history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search); }
function route() {
  let raw = ''; try { raw = decodeURIComponent(location.hash.slice(1)); } catch {}
  const [k, ...r] = raw.split('/'), arg = r.join('/');
  if (k === 'ideas') setView('list'); else if (k === 'ui') setView('screens'); else if (k === 'shot') { setView('screens'); const s = store.data.shots.find((x) => x.file === arg); if (s) shot(s); }
  else { setView('hill'); if (k === 'idea' && store.get(arg)) show(arg); if (k === 'new') $('#thought').focus(); }
}
const HOURS = [['Now', null], ['Day', 10.5], ['Sunset', 17.75], ['Night', 22]]; let hourAt = 0;
$('#hour').onclick = () => { hourAt = (hourAt + 1) % HOURS.length; $('#hour').textContent = HOURS[hourAt][0]; world?.setHour(HOURS[hourAt][1]); world?.setLeds(); };
$('#hour').textContent = 'Now';
document.querySelectorAll('nav [data-view]').forEach((b) => { b.onclick = () => { if (open) closeSheet(); setView(b.dataset.view); }; });
$('#walk').onclick = startWalk; $('#settings').onclick = settings;
$('#q').oninput = () => renderHits(); $('#q').onfocus = () => renderHits();
$('#q').onkeydown = (e) => { if (e.key === 'Enter') $('#hits .hit')?.click(); };
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#find')) $('#hits').hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('dialog[open]')) { if ($('#q').value) { $('#q').value = ''; renderHits(); } else closeSheet(); }
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,textarea,select,dialog')) return;
  if (e.key === '/') { e.preventDefault(); $('#q').focus(); } if (e.key === 'n') { e.preventDefault(); if (open) closeSheet(); $('#thought').focus(); }
});
$('#capture').onsubmit = (e) => {
  e.preventDefault(); const t = $('#thought').value.trim(); if (!t) { $('#thought').focus(); return; }
  const cut = t.split(/(?<=[.!?])\s|\s[-:]\s|: /)[0], title = (cut.length > 60 ? `${cut.slice(0, 57).replace(/\s+\S*$/, '')}` : cut).replace(/[.!?]$/, '');
  const known = [...new Map(store.ideas.flatMap((i) => i.tags).map((x) => [x.toLowerCase(), x])).values()], w = new Set(words(t));
  const tags = known.filter((x) => words(x).length && words(x).every((y) => w.has(y)));
  editor({ raw: join({ title: title.replace(/^./, (c) => c.toUpperCase()), summary: t === title ? '' : t, tags: tags.length ? `[${tags.join(', ')}]` : '', status: 'seed' }, BODY) });
};
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const mic = $('#mic'); mic.hidden = false; let rec = null;
  mic.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = navigator.language || 'en'; rec.interimResults = true; rec.continuous = true; const before = $('#thought').value;
    rec.onresult = (e) => { $('#thought').value = `${before} ${[...e.results].map((r) => r[0].transcript).join('')}`.trim(); };
    rec.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast(e.error === 'not-allowed' ? 'Allow the microphone in your browser to speak an idea.' : 'Speech input is not working here.'); };
    rec.onend = () => { rec = null; mic.setAttribute('aria-pressed', 'false'); mic.textContent = 'Speak'; $('#thought').focus(); };
    try { rec.start(); mic.setAttribute('aria-pressed', 'true'); mic.textContent = 'Stop'; } catch { rec = null; }
  };
}

function refresh() {
  if (open && !store.get(open)) closeSheet();
  world?.setIdeas(store.ideas); renderDock(); if (open) renderSheet(); if (view === 'list') renderList();
  if (!store.durable && store.pending.length) toast('This browser blocks storage, so changes last until you close the tab.');
}
store.addEventListener('change', (e) => { if (e.detail?.slug) vectors?.delete(e.detail.slug); refresh(); });
addEventListener('hashchange', route); addEventListener('resize', shift);

async function start() {
  renderDock();
  try {
    const { World } = await import('./world.js');
    await Promise.race([Promise.all(['800 60px', '600 60px'].map((f) => document.fonts.load(`${f} "Archivo Variable"`))), new Promise((r) => setTimeout(r, 1500))]);
    world = new World($('#gl'), $('#labels'), { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
    world.addEventListener('open', (e) => show(e.detail)); world.setIdeas(store.ideas); world.intro(); world.run();
  } catch (x) { console.error(x); world = null; $('[data-view=hill]').hidden = true; toast('This browser cannot draw the 3D hill, so here is the list.'); }
  route(); window.__board = { store, get world() { return world; } };
}
start();
