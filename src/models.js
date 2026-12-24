// One small 3D model per idea, built from primitives. Each builder returns an optional tick(time).
import * as T from 'three';

const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 24) => new T.CylinderGeometry(a, b, h, n);
const ball = (r, d = 2) => new T.IcosahedronGeometry(r, d);

// Kit handed to each builder: k.add(geometry, colour, position, options)
function kit(g) {
  const add = (geo, color, [x, y, z] = [0, 0, 0], o = {}) => {
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0, flatShading: !!o.flat, side: o.two ? T.DoubleSide : T.FrontSide }));
    if (o.glow) { m.material.emissive.set(o.glow); m.material.emissiveIntensity = o.power ?? 1.5; }
    if (o.map) { m.material.map = o.map; m.material.color.set('#fff'); }
    m.position.set(x, y, z);
    if (o.rot) m.rotation.set(...o.rot);
    m.userData.quiet = !!o.quiet; // no wireframe lines
    (o.in || g).add(m);
    return m;
  };
  const group = (x = 0, y = 0, z = 0) => { const n = new T.Group(); n.position.set(x, y, z); g.add(n); return n; };
  return { add, group };
}
function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const GOLD = '#f0ab22', INK = '#1b2433', PAPER = '#fbfaf5', RED = '#d8412f', BLUE = '#2c6bd1', LEAF = '#3f9a3a';

const BUILD = {
  // A fountain pen writing its own line
  pen({ add, group }) {
    add(box(4.6, 0.25, 3.4), INK, [0, 0.13, 0]);
    add(box(4.3, 0.2, 3.1), PAPER, [0, 0.33, 0]);
    for (let i = 0; i < 4; i++) add(box(3.6, 0.02, 0.03), '#9db9e6', [0, 0.45, -1 + i * 0.65], { quiet: true });
    const pts = [];
    for (let i = 0; i <= 70; i++) { const u = i / 70; pts.push(new T.Vector3(-1.7 + 3.1 * u + 0.16 * Math.sin(u * 50), 0.47, 0.3 - 0.26 * Math.sin(u * 50 + 1) * (0.6 + 0.4 * Math.sin(u * 11)))); }
    const curve = new T.CatmullRomCurve3(pts);
    const ink = add(new T.TubeGeometry(curve, 280, 0.04, 6), BLUE, [0, 0, 0], { quiet: true });
    const pen = group(); pen.rotation.set(0.3, 0, -0.5, 'ZXY');
    add(new T.ConeGeometry(0.22, 0.8, 4), GOLD, [0, 0.4, 0], { in: pen, metal: 0.65, rough: 0.25, rot: [Math.PI, 0, 0] });
    add(cyl(0.34, 0.26, 1.1), INK, [0, 1.3, 0], { in: pen, rough: 0.3 });
    add(cyl(0.38, 0.38, 0.16), GOLD, [0, 1.92, 0], { in: pen, metal: 0.65, rough: 0.25 });
    add(cyl(0.3, 0.38, 2.9), RED, [0, 3.45, 0], { in: pen, rough: 0.25 });
    add(ball(0.3), GOLD, [0, 4.92, 0], { in: pen, metal: 0.65, rough: 0.25 });
    const n = ink.geometry.index.count, p = new T.Vector3();
    return (t) => {
      const u = Math.min(1, ((t * 0.14) % 1.25));
      ink.geometry.setDrawRange(0, Math.floor((n * u) / 36) * 36);
      curve.getPoint(u, p); pen.position.set(p.x, p.y + (((t * 0.14) % 1.25) > 1 ? 0.35 : 0), p.z);
    };
  },
  // A potted plant that sways
  plant({ add, group }) {
    add(cyl(1.35, 0.95, 1.7, 28), '#c8643c', [0, 0.85, 0]);
    add(cyl(1.5, 1.5, 0.35, 28), '#d77a50', [0, 1.75, 0]);
    add(cyl(1.3, 1.3, 0.1, 28), '#4a3427', [0, 1.9, 0]);
    const s = new T.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.75, 0.5, 0.65, 1.6, 0, 2.3); s.bezierCurveTo(-0.65, 1.6, -0.75, 0.5, 0, 0);
    const leaf = new T.ShapeGeometry(s, 10); const a = leaf.attributes.position;
    for (let i = 0; i < a.count; i++) { const y = a.getY(i); a.setZ(i, -0.16 * y * y + 0.25 * Math.abs(a.getX(i))); }
    leaf.computeVertexNormals();
    const top = group(0, 1.9, 0), arms = [];
    add(cyl(0.09, 0.14, 2.6, 10), '#4d8a3a', [0, 1.3, 0], { in: top });
    for (let i = 0; i < 11; i++) {
      const arm = new T.Group(); arm.position.y = 0.5 + i * 0.21; arm.rotation.y = i * 2.4; top.add(arm);
      const m = add(leaf, i % 3 ? LEAF : '#6cc04a', [0, 0, 0.08], { in: arm, two: true, rot: [0.95 - i * 0.055, 0, 0] });
      m.scale.setScalar(1.05 - i * 0.04); arms.push(m);
    }
    return (t) => { top.rotation.z = 0.04 * Math.sin(t * 0.9); arms.forEach((m, i) => { m.rotation.x = 0.95 - i * 0.055 + 0.06 * Math.sin(t * 1.4 + i); }); };
  },
  // Loose sheets settling into a table
  pages({ add, group }) {
    for (let i = 0; i < 5; i++) add(box(3, 0.12, 2.2), i % 2 ? '#e4e8f0' : PAPER, [0.12 * Math.sin(i * 3), 0.1 + i * 0.17, 0.3 + 0.1 * Math.cos(i * 2)], { rot: [0, 0.12 * Math.sin(i * 5), 0] });
    const sheet = group(0, 1, -0.5); sheet.rotation.x = -0.12;
    add(box(3.5, 4.3, 0.14), PAPER, [0, 2.15, 0], { in: sheet });
    add(box(3, 0.5, 0.08), BLUE, [0, 3.75, 0.1], { in: sheet });
    const bars = [];
    [0.9, 0.55, 0.75, 0.4, 0.65].forEach((w, r) => {
      add(box(1, 0.3, 0.06), '#aeb9cb', [-1, 3.05 - r * 0.58, 0.1], { in: sheet });
      const b = add(box(1.8, 0.3, 0.1), [LEAF, GOLD, LEAF, RED, GOLD][r], [0.6, 3.05 - r * 0.58, 0.12], { in: sheet }); bars.push([b, w]);
    });
    return (t) => bars.forEach(([b, w], r) => { const s = w * (0.88 + 0.12 * Math.sin(t * 0.8 + r)); b.scale.x = s; b.position.x = -0.3 + 0.9 * s; });
  },
  // Three clinics and a hub. Only the small gold weights travel; the records stay home.
  network({ add, group }) {
    const hub = add(ball(0.85, 1), GOLD, [0, 3.7, 0], { metal: 0.65, rough: 0.25, flat: true });
    add(cyl(0.12, 0.3, 3, 12), INK, [0, 1.5, 0]);
    add(cyl(1, 1.15, 0.3, 24), INK, [0, 0.15, 0]);
    const packs = [];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.5, x = Math.cos(a) * 2.1, z = Math.sin(a) * 2.1;
      add(box(1.25, 1.5, 1.1), PAPER, [x, 0.75, z], { rot: [0, -a + 1.57, 0] });
      add(box(1.4, 0.16, 1.25), ['#1f9e9a', BLUE, RED][i], [x, 1.55, z], { rot: [0, -a + 1.57, 0] });
      const f = group(x, 2.0, z); f.rotation.y = -a + 1.57;
      add(box(0.62, 0.2, 0.16), RED, [0, 0, 0], { in: f }); add(box(0.2, 0.62, 0.16), RED, [0, 0, 0], { in: f });
      const c = new T.QuadraticBezierCurve3(new T.Vector3(x, 1.7, z), new T.Vector3(x * 0.9, 3.7, z * 0.9), new T.Vector3(0, 3.7, 0));
      add(new T.TubeGeometry(c, 20, 0.045, 6), '#8b97ab', [0, 0, 0], { quiet: true, metal: 0.8 });
      packs.push([add(box(0.26, 0.26, 0.26), GOLD, [x, 2, z], { glow: '#ffb52e', power: 0.9 }), c, i]);
    }
    const p = new T.Vector3();
    return (t) => {
      hub.rotation.y = t * 0.4;
      packs.forEach(([m, c, i]) => { const u = 0.5 - 0.5 * Math.cos(t * 1.1 + i * 0.5); c.getPoint(u, p); m.position.copy(p); m.rotation.set(t, t, 0); });
    };
  },
  // A face being scanned: smooth on one side, faceted on the other
  face({ add, group }) {
    add(cyl(1.5, 1.7, 0.4, 32), INK, [0, 0.2, 0]);
    const prof = [[0.75, 0], [0.62, 0.5], [0.66, 0.9], [1.05, 1.25], [1.32, 1.9], [1.42, 2.7], [1.3, 3.4], [0.95, 3.95], [0.45, 4.2], [0, 4.25]].map(([x, y]) => new T.Vector2(x, y));
    add(new T.LatheGeometry(new T.SplineCurve(prof).getPoints(28), 24, 0, Math.PI), '#e9b38f', [0, 0.4, 0], { two: true, quiet: true });
    add(new T.LatheGeometry(prof, 6, Math.PI, Math.PI), BLUE, [0, 0.4, 0], { two: true, flat: true, metal: 0.4, rough: 0.35 });
    [[0.52, INK], [-0.52, '#8fe3ff']].forEach(([x, c]) => add(ball(0.17), c, [x, 3.25, 1.2], c === INK ? {} : { glow: '#4fc8ff', power: 1.2 }));
    add(new T.ConeGeometry(0.2, 0.7, 4), '#dda07b', [0, 2.7, 1.45], { rot: [-0.25, 0.78, 0] });
    const ring = add(new T.TorusGeometry(2, 0.07, 8, 48), '#ff5a3c', [0, 2, 0], { rot: [1.571, 0, 0], glow: '#ff5a3c' });
    return (t) => { ring.position.y = 2.5 + 1.9 * Math.sin(t * 0.9); };
  },
  // A control tower with a sweeping radar and one aircraft in the pattern
  tower({ add, group }) {
    add(box(2.6, 0.7, 2.6), '#c9d1dc', [0, 0.35, 0]);
    add(cyl(0.6, 0.95, 3.2, 10), PAPER, [0, 2.2, 0]);
    add(cyl(1.5, 0.75, 0.6, 10), INK, [0, 4.05, 0]);
    add(cyl(1.65, 1.35, 0.8, 10), '#5fb4e8', [0, 4.75, 0], { metal: 0.5, rough: 0.12, flat: true });
    add(cyl(1.45, 1.7, 0.22, 10), RED, [0, 5.25, 0]);
    const dish = group(0, 5.4, 0);
    add(cyl(0.06, 0.06, 0.5, 8), INK, [0, 0.2, 0], { in: dish });
    add(box(1.7, 0.42, 0.12), GOLD, [0, 0.55, 0], { in: dish, metal: 0.8, rough: 0.3 });
    const orbit = group(0, 3.6, 0), plane = new T.Group(); plane.position.set(2.7, 0, 0); orbit.add(plane);
    add(new T.CapsuleGeometry(0.13, 0.9, 4, 10), PAPER, [0, 0, 0], { in: plane, rot: [1.571, 0, 0] });
    add(box(1.35, 0.05, 0.28), RED, [0, 0, 0.05], { in: plane });
    add(box(0.5, 0.05, 0.18), RED, [0, 0.05, 0.52], { in: plane });
    add(box(0.05, 0.36, 0.2), RED, [0, 0.2, 0.52], { in: plane });
    return (t) => { dish.rotation.y = t * 1.6; orbit.rotation.y = t * 0.55; plane.position.y = 0.3 * Math.sin(t * 0.7); plane.rotation.z = 0.35; };
  },
  // A small home server
  server({ add, group }) {
    add(box(3.4, 0.25, 2.6), INK, [0, 0.13, 0]);
    const leds = [];
    for (let i = 0; i < 3; i++) {
      const y = 0.95 + i * 1.4;
      add(box(3.2, 1.2, 2.4), i === 1 ? '#3a4659' : '#2a3444', [0, y, 0], { rough: 0.4, metal: 0.4 });
      for (let j = 0; j < 7; j++) add(box(0.1, 0.7, 0.06), '#7c8aa0', [-1.3 + j * 0.2, y, 1.22], { quiet: true });
      for (let j = 0; j < 4; j++) leds.push(add(box(0.16, 0.16, 0.08), '#4be37a', [0.45 + j * 0.3, y + 0.28, 1.22], { glow: j === 3 ? '#ffb52e' : '#38e06c', quiet: true }));
      add(box(1.1, 0.12, 0.08), GOLD, [0.9, y - 0.25, 1.22], { metal: 0.65, rough: 0.3 });
    }
    const fan = group(0, 4.55, 0);
    add(new T.TorusGeometry(0.85, 0.1, 8, 28), GOLD, [0, 4.55, 0], { rot: [1.571, 0, 0], metal: 0.65, rough: 0.3 });
    for (let i = 0; i < 5; i++) { const b = new T.Group(); b.rotation.y = i * 1.257; fan.add(b); add(box(0.7, 0.05, 0.3), PAPER, [0.42, 0, 0], { in: b, rot: [0.5, 0, 0] }); }
    return (t) => { fan.rotation.y = t * 3; leds.forEach((l, i) => { l.material.emissiveIntensity = Math.sin(t * (3 + (i % 5)) + i * 1.7) > -0.2 ? 2 : 0.1; }); };
  },
  // An oscilloscope with a live trace
  scope({ add }) {
    add(box(4.6, 3.3, 2), '#dfe4ea', [0, 1.95, 0]);
    [-1.7, 1.7].forEach((x) => add(box(0.5, 0.3, 1.8), INK, [x, 0.15, 0]));
    add(box(2.9, 2.5, 0.1), INK, [-0.65, 2.05, 1.02]);
    const N = 90, pos = new Float32Array(N * 6), idx = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const wave = (off, color) => {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos.slice(), 3)); g.setIndex(idx);
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N * 6).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
      const m = add(g, color, [-0.65, 2.05 + off, 1.1], { glow: color, power: 1.8, quiet: true, two: true }); m.frustumCulled = false; return m;
    };
    const w1 = wave(0.45, '#ffd23c'), w2 = wave(-0.55, '#46d6ff');
    const knobs = [[1.45, 3, 0.32], [1.45, 2.05, 0.24], [1.95, 1.4, 0.2], [1.2, 1.4, 0.2]].map(([x, y, r]) => add(cyl(r, r, 0.35, 20), GOLD, [x, y, 1.15], { rot: [1.571, 0, 0], metal: 0.9, rough: 0.3 }));
    add(new T.TorusGeometry(0.9, 0.09, 8, 24, Math.PI), INK, [0, 3.6, 0]);
    const set = (m, f) => { const a = m.geometry.attributes.position; for (let i = 0; i < N; i++) { const x = -1.3 + (2.6 * i) / (N - 1), y = f(x); a.setXYZ(i * 2, x, y - 0.035, 0); a.setXYZ(i * 2 + 1, x, y + 0.035, 0); } a.needsUpdate = true; };
    return (t) => { set(w1, (x) => 0.42 * Math.sin(x * 5 - t * 3)); set(w2, (x) => 0.42 * Math.exp(-((((x + 1.3 + t * 0.7) % 1.3) + 1.3) % 1.3) * 2.4) * 1.6 - 0.3); knobs[0].rotation.y = 0.5 * Math.sin(t * 0.4); };
  },
  // A phone
  phone({ add }) {
    add(box(2.6, 5, 0.35), INK, [0, 2.7, 0], { rough: 0.3 });
    add(box(2.3, 4.5, 0.06), '#eaf3ff', [0, 2.7, 0.2], { glow: '#bcd9ff', power: 0.25 });
    const cards = [0, 1, 2].map((i) => add(box(2, 0.95, 0.1), [LEAF, GOLD, BLUE][i], [0, 4.1 - i * 1.15, 0.28]));
    add(cyl(0.28, 0.28, 0.1), RED, [0, 0.85, 0.28], { rot: [1.571, 0, 0] });
    add(box(2.8, 0.25, 1.6), GOLD, [0, 0.12, 0], { metal: 0.65, rough: 0.3 });
    return (t) => cards.forEach((c, i) => { c.position.z = 0.3 + 0.16 * Math.max(0, Math.sin(t * 1.2 - i * 0.9)); });
  },
  // A folded map with a pin
  map({ add, group }) {
    for (let i = 0; i < 4; i++) add(box(1.25, 0.1, 3.2), i % 2 ? '#dff0d2' : '#f3f0df', [-1.8 + i * 1.2, 0.45, 0], { rot: [0, 0, i % 2 ? 0.28 : -0.28] });
    const pin = group(0.4, 0.6, 0);
    add(ball(1.05, 3), RED, [0, 3, 0], { in: pin, rough: 0.3 }); add(new T.ConeGeometry(0.93, 2.5, 28), RED, [0, 1.35, 0], { in: pin, rot: [Math.PI, 0, 0], rough: 0.3 });
    add(ball(0.42, 2), PAPER, [0, 3, 0.8], { in: pin });
    const dots = [0, 1, 2, 3, 4].map((i) => add(ball(0.13, 1), BLUE, [-1.9 + i * 0.45, 0.8, 1 - i * 0.2]));
    return (t) => { pin.position.y = 0.6 + 0.35 * Math.abs(Math.sin(t * 1.3)); dots.forEach((d, i) => d.scale.setScalar(0.6 + 0.6 * Math.max(0, Math.sin(t * 2.5 - i * 0.7)))); };
  },
  // A radio mast sending rings
  antenna({ add }) {
    add(box(2.6, 0.3, 2.6), INK, [0, 0.15, 0]);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; add(cyl(0.06, 0.1, 4.7, 6), RED, [Math.cos(a) * 0.45, 2.6, Math.sin(a) * 0.45], { rot: [-Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17] }); }
    for (let i = 0; i < 4; i++) add(new T.TorusGeometry(0.8 - i * 0.18, 0.05, 6, 3), PAPER, [0, 0.9 + i * 1.1, 0], { rot: [1.571, 0, 0] });
    for (let i = 0; i < 3; i++) add(box(0.4, 1, 0.14), PAPER, [Math.cos(i * 2.094) * 0.5, 5, Math.sin(i * 2.094) * 0.5], { rot: [0, 1.571 - i * 2.094, 0] });
    const rings = [0, 1, 2].map(() => add(new T.TorusGeometry(1, 0.045, 6, 40), GOLD, [0, 5, 0], { rot: [1.571, 0, 0], glow: '#ffb52e', quiet: true }));
    return (t) => rings.forEach((r, i) => { const u = (t * 0.4 + i / 3) % 1; r.scale.setScalar(0.6 + u * 2); r.material.emissiveIntensity = 1.6 * (1 - u); });
  },
  // A small robot
  robot({ add, group }) {
    add(cyl(1, 1.2, 0.5, 24), INK, [0, 0.25, 0]); add(box(2.3, 1.9, 1.6), PAPER, [0, 1.5, 0]);
    add(box(1.2, 0.8, 0.1), BLUE, [0, 1.55, 0.83]); add(cyl(0.25, 0.25, 0.4, 12), GOLD, [0, 2.6, 0], { metal: 0.65, rough: 0.3 });
    const head = group(0, 3.5, 0);
    add(box(2, 1.4, 1.5), PAPER, [0, 0, 0], { in: head }); add(box(1.6, 0.75, 0.1), INK, [0, 0, 0.76], { in: head });
    [-0.4, 0.4].forEach((x) => add(ball(0.16), '#8fe3ff', [x, 0, 0.84], { in: head, glow: '#4fc8ff' }));
    add(cyl(0.04, 0.04, 0.7, 6), INK, [0, 1, 0], { in: head }); add(ball(0.18), RED, [0, 1.4, 0], { in: head, glow: '#ff5a3c', power: 0.8 });
    const arms = [-1, 1].map((s) => { const a = group(s * 1.35, 2.2, 0); add(cyl(0.18, 0.18, 1.5, 10), GOLD, [s * 0.1, -0.7, 0], { in: a, metal: 0.65, rough: 0.3 }); return a; });
    return (t) => { head.rotation.y = 0.5 * Math.sin(t * 0.7); arms[1].rotation.z = 0.4 + 0.3 * Math.sin(t * 2); arms[0].rotation.x = 0.3 * Math.sin(t); };
  },
  // Anything else: a chip, its shape set by the idea's name
  chip({ add }, idea) {
    let h = 7; for (const c of idea.slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const w = 2.8 + (h % 4) * 0.35, d = 2.4 + ((h >> 3) % 4) * 0.35, n = 5 + ((h >> 6) % 4), hgt = 1.1 + ((h >> 9) % 3) * 0.25;
    const label = paint(512, 512, (c, W, H) => {
      c.fillStyle = '#222b39'; c.fillRect(0, 0, W, H); c.fillStyle = '#e8ecf2'; c.font = '700 92px "Archivo Variable", sans-serif'; c.textAlign = 'center';
      idea.title.split(/\s+/).slice(0, 3).forEach((s, i, a) => c.fillText(s.slice(0, 9), W / 2, H / 2 + 34 + (i - (a.length - 1) / 2) * 104));
      c.beginPath(); c.arc(60, 60, 22, 0, 7); c.fill();
    });
    add(box(w, hgt, d), '#222b39', [0, 0.5 + hgt / 2, 0], { rough: 0.5 });
    add(new T.PlaneGeometry(w * 0.94, d * 0.94), '#fff', [0, 0.52 + hgt, 0], { rot: [-1.571, 0, 0], map: label, quiet: true });
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      add(box(0.18, 0.1, 0.45), GOLD, [x, 0.9, s * (d / 2 + 0.2)], { metal: 0.65, rough: 0.25 }); add(box(0.18, 0.9, 0.1), GOLD, [x, 0.45, s * (d / 2 + 0.42)], { metal: 0.65, rough: 0.25 });
    }
  },
};
export const MODEL_NAMES = Object.keys(BUILD);

const PICK = [
  ['pen', /handwrit|writing|\bocr\b|blog|essay|notes?\b|journal/], ['plant', /plant|garden|farm|water(ing)?\b|crop|leaf/],
  ['network', /federat|network|hospital|clinic|distributed|mesh|blockchain/], ['pages', /syllab|grade|pdf|document|spreadsheet|table|tracker|budget/],
  ['face', /deepfake|face|vision|image|photo|camera/], ['tower', /aviation|airport|flight|aircraft|drone/], ['server', /server|homelab|proxmox|self-?host|cloud|on-?prem|database/],
  ['scope', /circuit|oscilloscope|electronics|signal|simulat|\blab\b/], ['antenna', /antenna|wireless|\b[56]g\b|radio|beam|satellite/], ['map', /\bmap|direction|navigat|campus|location|route/],
  ['phone', /\bapp\b|mobile|ios|android|phone|workout/], ['robot', /robot|agent|assistant|chatbot|autonomous/],
];
export function pickModel(i) {
  if (BUILD[i.model]) return i.model;
  for (const s of [i.title, `${i.summary} ${i.tags.join(' ')}`]) { const t = s.toLowerCase(); const hit = PICK.find(([, re]) => re.test(t)); if (hit) return hit[0]; }
  return 'chip';
}

// Wraps a model so that everything under the cut is solid and everything over it is wireframe.
export function makeModel(idea) {
  const g = new T.Group();
  const tick = BUILD[pickModel(idea)](kit(g), idea);
  const solid = new T.Plane(new T.Vector3(0, -1, 0), 0), ghost = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const line = new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, clippingPlanes: [ghost] });
  const film = new T.MeshBasicMaterial({ color: '#d9ecff', transparent: true, opacity: 0.1, depthWrite: false, side: T.DoubleSide, clippingPlanes: [ghost] });
  const meshes = []; g.traverse((m) => { if (m.isMesh) meshes.push(m); });
  for (const m of meshes) {
    m.material.clippingPlanes = [solid]; m.material.clipShadows = true;
    m.castShadow = !m.userData.quiet; m.receiveShadow = true;
    if (!m.userData.quiet) { m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry, 28), line)); m.add(new T.Mesh(m.geometry, film)); }
  }
  tick?.(1.2);
  g.updateMatrixWorld(true);
  const height = new T.Box3().setFromObject(g).max.y + 0.05;
  return {
    group: g, tick, height,
    // cut: 0 = all wireframe, 1 = all solid. baseY is the model's height above sea level, scale its size.
    setCut(cut, baseY, scale) { const y = cut <= 0 ? baseY - 1 : cut >= 1 ? 1e4 : baseY + height * scale * cut; solid.constant = y; ghost.constant = -y; line.visible = film.visible = cut < 1; },
    dispose() { g.traverse((m) => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); },
  };
}
export { kit, paint, box, cyl, GOLD, INK, PAPER, RED };
