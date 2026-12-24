// A tiny PCB autorouter: A* on a grid, octilinear moves, pads as keep-outs,
// and a price for bends and for running beside a trace that is already there.
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function autoroute(from, pads, { clear = 4, margin = 7 } = {}) {
  if (!pads.length) return [];
  const R = Math.ceil(Math.max(12, ...pads.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))))) + margin;
  const W = 2 * R + 1;
  const id = (x, z) => (z + R) * W + (x + R);
  const cost = new Float32Array(W * W);
  const owner = new Int16Array(W * W).fill(-1);
  pads.forEach((p, n) => {
    for (let z = -clear; z <= clear; z++) for (let x = -clear; x <= clear; x++) {
      const X = p.x + x, Z = p.z + z;
      if (Math.abs(X) <= R && Math.abs(Z) <= R) owner[id(X, Z)] = n;
    }
  });
  const near = (x, z) => Math.hypot(x - from.x, z - from.z) < clear + 1;

  return pads.map((goal, n) => {
    const best = new Float32Array(W * W * 9).fill(Infinity);
    const prev = new Int32Array(W * W * 9).fill(-1);
    const heap = [];
    const push = (f, s) => {
      let i = heap.push([f, s]) - 1;
      while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]]; i = c;
        }
      }
      return top;
    };
    const h = (x, z) => { const a = Math.abs(x - goal.x), b = Math.abs(z - goal.z); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const s0 = id(from.x, from.z) * 9 + 8;
    best[s0] = 0;
    push(h(from.x, from.z), s0);
    let end = -1;
    while (heap.length) {
      const [, s] = pop();
      const cell = Math.floor(s / 9), d0 = s % 9;
      const x = (cell % W) - R, z = Math.floor(cell / W) - R;
      if (x === goal.x && z === goal.z) { end = s; break; }
      for (let d = 0; d < 8; d++) {
        const turn = d0 === 8 ? 0 : Math.min((d - d0 + 8) % 8, (d0 - d + 8) % 8);
        if (turn > 1) continue;
        const X = x + DIRS[d][0], Z = z + DIRS[d][1];
        if (Math.abs(X) > R || Math.abs(Z) > R) continue;
        const c = id(X, Z);
        if (owner[c] !== -1 && owner[c] !== n) continue;
        const g = best[s] + (d % 2 ? 1.414 : 1) + turn * 0.8 + (near(X, Z) ? 0 : cost[c]);
        const t = c * 9 + d;
        if (g < best[t]) { best[t] = g; prev[t] = s; push(g + h(X, Z), t); }
      }
    }
    if (end < 0) return [{ ...from }, { x: goal.x, z: goal.z }];
    const path = [];
    for (let s = end; s >= 0; s = prev[s]) {
      const cell = Math.floor(s / 9);
      path.push({ x: (cell % W) - R, z: Math.floor(cell / W) - R });
    }
    path.reverse();
    for (const p of path) for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) {
      if (Math.abs(p.x + x) <= R && Math.abs(p.z + z) <= R) cost[id(p.x + x, p.z + z)] += x || z ? 3 : 8;
    }
    // Keep only the corners.
    return path.filter((p, i) => {
      const a = path[i - 1], b = path[i + 1];
      return !a || !b || p.x - a.x !== b.x - p.x || p.z - a.z !== b.z - p.z;
    });
  });
}
