# Idea Board

A green hill that is also a circuit board: https://3hsann.github.io/idea-notebook

Every idea is a 3D model on a gold pad. It starts as wireframe and turns solid from the ground up as you tick off its steps. A battery in the middle powers one idea at a time. Everything is still a plain Markdown file in this repo.

## Daily use

| To do this | Do this |
| --- | --- |
| Write down an idea | Type or speak in the bar at the bottom. `n` jumps to it. Bookmark `/#new` on your phone |
| Tick a step | Open the idea and tick the box |
| Start building | Give it the battery. If another idea has it, finish that one or shelve it with a reason |
| Decide what to drop | Review ideas. It walks through open ideas, longest untouched first |
| Find something | `/`, then type. Search by meaning finds the same thought in other words |
| Keep a screenshot | Screens, then drop the image |

## Connect GitHub (once per browser)

Without this, edits stay in your browser until you copy them to GitHub.

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new)
2. Repository access: only `idea-notebook`. Permissions: Contents, read and write
3. Paste it in Settings on the site

The token is stored in that browser and sent only to GitHub. Every page under `3hsann.github.io` can read the same browser storage, so only publish pages there that you trust.

## AI

- **Search by meaning** runs a small embedding model (all-MiniLM-L6-v2) in the browser. No account. It also improves the closest ideas and duplicate checks.
- **Write it up, Stress test, Splice** use Claude with an API key, or Ollama. With neither, they open the prompt in Claude, and you paste the answer into a new idea to fill in the form.
- For Ollama, start it with `OLLAMA_ORIGINS=https://3hsann.github.io`. Browsers only allow `localhost` or an https address.

Nothing AI writes is saved until you accept it.

## Idea files

`ideas/<name>.md`, starting from `ideas/_template.md`.

- `status`: `seed`, `planned`, `building`, `done` or `shelved`
- `model` (optional): `pen`, `plant`, `pages`, `network`, `face`, `tower`, `server`, `scope`, `phone`, `map`, `antenna`, `robot` or `chip`. Left out, the site picks one from the title and tags
- `link` (optional): address of the finished project
- `- [ ]` lines are steps

Screenshots go in `ui/`, with optional notes in a Markdown file of the same name (`title`, `tags`, `source`). Folders in `pages/` are served as they are, such as `/the-open-future/`.

## Run it locally

```
npm install
npm run dev
```

Then open http://localhost:8000. `npm test` runs the tests.

| File | What it does |
| --- | --- |
| `src/world.js` | Hill, grass, sky, traces, camera |
| `src/models.js` | The 3D models |
| `src/route.js` | The autorouter for the traces |
| `src/main.js` | Everything you click |
| `src/store.js` | Edits and saving to GitHub |
| `src/ai.js` | Prompts, Claude, Ollama, meaning search |

The previous retro desktop is on the `retro-desktop` branch.
