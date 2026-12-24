// Two kinds of AI. Meaning search runs in the browser with no account.
// Writing help goes to Claude or to an Ollama server, whichever is set up in Settings.
let worker, seq = 0;
const waiting = new Map();
const cache = new Map();

export async function embed(texts, onProgress) {
  const need = [...new Set(texts.filter((t) => !cache.has(t)))];
  if (need.length) {
    if (!worker) {
      worker = new Worker('embed.worker.js', { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (data.progress != null) { worker.report?.(data.progress); return; }
        const w = waiting.get(data.id); waiting.delete(data.id);
        if (data.error) w?.reject(new Error(data.error)); else w?.resolve(data.vectors);
      };
      worker.onerror = () => { waiting.forEach((w) => w.reject(new Error('The search model could not start in this browser.'))); waiting.clear(); worker = null; };
    }
    if (onProgress) worker.report = onProgress;
    const id = ++seq;
    const v = await new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, texts: need }); });
    need.forEach((t, i) => cache.set(t, v[i]));
  }
  return texts.map((t) => cache.get(t));
}
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const gist = (i) => `${i.title}. ${i.summary} ${i.tags.join(', ')}`.slice(0, 600);

export const aiName = (c) => (c.ai === 'claude' && c.claudeKey ? 'Claude' : c.ai === 'ollama' && c.ollamaModel ? 'Ollama' : '');

export async function ask(conf, system, user) {
  const who = aiName(conf);
  let r;
  try {
    r = who === 'Claude'
      ? await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': conf.claudeKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: conf.claudeModel || 'claude-sonnet-5-6', max_tokens: 8000, system, messages: [{ role: 'user', content: user }] }),
      })
      : await fetch(`${(conf.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '')}/api/chat`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: conf.ollamaModel, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      });
  } catch {
    throw new Error(who === 'Claude' ? 'Could not reach Claude. Check your connection.' : 'Could not reach Ollama. Check that it is running, that OLLAMA_ORIGINS allows this site, and that the address is https or localhost.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${who} answered: ${j.error?.message || j.error || `error ${r.status}`}`);
  const text = who === 'Claude' ? (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('') : j.message?.content || '';
  if (!text.trim()) throw new Error(`${who} sent back an empty answer. Try again.`);
  return text.trim();
}

export function unfence(t) {
  t = t.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const m = t.match(/```(?:markdown|md)?\s*\n(---\n[\s\S]*?)\n```\s*$/) || t.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/);
  t = (m ? m[1] : t).trim();
  const at = t.search(/^---\s*\n(?:.*\n)*?title:/m);
  return at > 0 ? t.slice(at) : t;
}

const FORMAT = `Reply with one Markdown file and nothing else, in exactly this shape:
---
title: Short name
summary: One plain sentence.
tags: [Two, To, Four]
status: seed
---

## Why this is interesting

## Smallest version worth using

## Open questions

## Roadmap

- [ ] First step, doable in one evening
- [ ] (4 to 8 steps in total, each one checkable)`;
const VOICE = 'You help a computer engineering student turn ideas into finished projects. Be concrete and plain. Do not flatter. Do not invent facts, sources or numbers.';

export const PROMPTS = {
  shape: (raw) => [`${VOICE} Turn the rough idea into a project file. Keep the author's intent and wording where you can. Put anything you had to guess under Open questions. ${FORMAT}`, raw],
  test: (raw) => [`${VOICE} Stress test this idea the way a skeptical reviewer would. Reply in Markdown with these parts and no title: "**What would kill it**" (three bullets, hardest first), "**What it assumes**" (two or three bullets), "**Cheapest test**" (one experiment that could prove the idea wrong in a day or less).`, raw],
  splice: (a, b) => [`${VOICE} Combine these two ideas into one project that is better than either alone. If they do not really fit together, say so in the first section and give the most honest overlap. ${FORMAT}`, `IDEA A\n\n${a}\n\nIDEA B\n\n${b}`],
};
export const claudeLink = ([s, u]) => `https://claude.ai/new?q=${encodeURIComponent(`${s}\n\n---\n\n${u}`.slice(0, 5000))}`;
