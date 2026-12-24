// What the site knows: the files it was built from, plus edits made here that are not on GitHub yet.
import { parse, split } from './idea.js';

const KEY = 'ideaboard.v1';
const CONF = 'ideaboard.settings.v1';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export class Store extends EventTarget {
  constructor(data) {
    super();
    this.data = data;
    this.base = new Map(data.ideas.map((i) => [i.slug, i]));
    const s = read(KEY);
    this.edits = s.edits || {};   // slug -> { raw, at, from }: changed here, not on GitHub
    this.saved = s.saved || {};   // slug -> { raw | null, at }: on GitHub, but newer than this build
    this.conf = read(CONF);
    for (const [slug, v] of Object.entries(this.saved)) {
      if (Date.parse(data.commit) >= Date.parse(v.at) || (this.base.get(slug)?.raw ?? null) === v.raw) delete this.saved[slug];
    }
    for (const [slug, e] of Object.entries(this.edits)) if (this.base.get(slug)?.raw === e.raw) delete this.edits[slug];
    this.persist();
  }
  persist() { this.durable = write(KEY, { edits: this.edits, saved: this.saved }); }
  changed(detail) { this.persist(); this.dispatchEvent(new CustomEvent('change', { detail })); }
  setConf(patch) { Object.assign(this.conf, patch); return write(CONF, this.conf); }

  // The newest version known to be on GitHub.
  remoteRaw(slug) { return slug in this.saved ? this.saved[slug].raw : this.base.get(slug)?.raw ?? null; }

  get ideas() {
    const slugs = new Set([...this.base.keys(), ...Object.keys(this.saved), ...Object.keys(this.edits)]);
    const out = [];
    for (const slug of slugs) {
      const raw = this.edits[slug]?.raw ?? this.remoteRaw(slug);
      if (raw == null) continue;
      const b = this.base.get(slug);
      const e = this.edits[slug] || this.saved[slug];
      out.push(parse(slug, raw, { created: b?.created || e?.created || e?.at, touched: e?.at || b?.touched, pending: slug in this.edits, isNew: this.remoteRaw(slug) == null }));
    }
    return out.sort((a, b) => Date.parse(a.created) - Date.parse(b.created) || a.slug.localeCompare(b.slug));
  }
  get(slug) { return this.ideas.find((i) => i.slug === slug); }
  get powered() { return this.ideas.find((i) => i.status === 'building'); }
  get pending() { return Object.keys(this.edits); }

  put(slug, raw) {
    const remote = this.remoteRaw(slug);
    if (raw === remote) delete this.edits[slug];
    else {
      const at = new Date().toISOString();
      this.edits[slug] = { raw, at, created: this.edits[slug]?.created || this.base.get(slug)?.created || this.saved[slug]?.created || at, from: this.edits[slug] ? this.edits[slug].from : remote };
    }
    this.changed({ slug });
  }
  discard(slug) { delete this.edits[slug]; this.changed({ slug }); }

  /* ---- GitHub ---- */
  get token() { return this.conf.token || ''; }
  async gh(path, opt = {}) {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${this.data.repo}/${path}`, {
        ...opt, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.token}`, ...(opt.body && { 'Content-Type': 'application/json' }) },
      });
    } catch { throw new Error('Could not reach GitHub. Your changes are still on this device.'); }
    if (r.status === 404 && !opt.method) return null;
    if (!r.ok) {
      const why = { 401: 'GitHub rejected the token. It may have expired. Add a new one in Settings.', 403: 'This token cannot write to the repo. Give it "Contents: read and write".', 404: 'This token cannot see the repo. Check that the repo is selected on the token.', 409: 'The file changed on GitHub while saving. Try again.' }[r.status];
      throw new Error(why || `GitHub answered with error ${r.status}.`);
    }
    return r.json();
  }
  async getFile(path) {
    const f = await this.gh(`contents/${encodeURI(path)}?ref=${this.data.branch}`);
    return f && { sha: f.sha, text: fromB64(f.content || '') };
  }
  async saveOne(slug) {
    const e = this.edits[slug];
    const path = `ideas/${slug}.md`;
    const now = await this.getFile(path);
    if (now && now.text === e.raw) { this.settle(slug, e, new Date().toISOString()); return; }
    if ((now?.text ?? null) !== (e.from ?? null)) {
      const err = new Error(now ? 'This file was changed on GitHub since you started editing.' : 'This file was deleted on GitHub since you started editing.');
      err.conflict = { slug, theirs: now?.text ?? null };
      throw err;
    }
    const title = split(e.raw).meta.title || slug;
    const res = await this.gh(`contents/${encodeURI(path)}`, {
      method: 'PUT',
      body: JSON.stringify({ message: `${now ? 'Update' : 'Add'} idea: ${title}`, content: toB64(e.raw), branch: this.data.branch, ...(now && { sha: now.sha }) }),
    });
    this.settle(slug, e, res.commit?.committer?.date || new Date().toISOString());
  }
  settle(slug, e, at) {
    this.saved[slug] = { raw: e.raw, at, created: e.created };
    // Keep anything typed while the save was on its way.
    if (this.edits[slug] && this.edits[slug].raw !== e.raw) this.edits[slug].from = e.raw;
    else delete this.edits[slug];
    this.changed({ slug, saved: true });
  }
  // After a conflict: keep mine (it replaces theirs on the next save) or take theirs.
  resolve({ slug, theirs }, mine) {
    this.saved[slug] = { raw: theirs, at: new Date().toISOString(), created: this.edits[slug]?.created };
    if (mine) this.edits[slug].from = theirs; else delete this.edits[slug];
    this.changed({ slug });
  }
  async remove(slug) {
    if (this.remoteRaw(slug) != null) {
      const now = await this.getFile(`ideas/${slug}.md`);
      let at = new Date().toISOString();
      if (now) {
        const res = await this.gh(`contents/${encodeURI(`ideas/${slug}.md`)}`, { method: 'DELETE', body: JSON.stringify({ message: `Remove idea: ${slug}`, sha: now.sha, branch: this.data.branch }) });
        at = res.commit?.committer?.date || at;
      }
      this.saved[slug] = { raw: null, at };
    }
    delete this.edits[slug];
    this.changed({ slug });
  }
  async upload(name, buffer) {
    const path = `ui/${name}`;
    if (await this.gh(`contents/${encodeURI(path)}?ref=${this.data.branch}`)) throw new Error(`There is already a screenshot called ${name}. Rename the file and try again.`);
    await this.gh(`contents/${encodeURI(path)}`, { method: 'PUT', body: JSON.stringify({ message: `Add screenshot: ${name}`, content: bytesToB64(new Uint8Array(buffer)), branch: this.data.branch }) });
  }
  newFileUrl(slug, raw) { return `https://github.com/${this.data.repo}/new/${this.data.branch}/ideas?filename=${encodeURIComponent(slug)}.md&value=${encodeURIComponent(raw)}`; }
  editUrl(slug) { return `https://github.com/${this.data.repo}/edit/${this.data.branch}/ideas/${encodeURIComponent(slug)}.md`; }
}

export function bytesToB64(b) { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
export const toB64 = (t) => bytesToB64(new TextEncoder().encode(t));
export const fromB64 = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
