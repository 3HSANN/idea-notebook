// The hill: terrain, grass, sky, gold traces and the ideas standing on it.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { autoroute } from './route.js';
import { makeModel, kit, paint, box, cyl, GOLD, INK, RED } from './models.js';

const SCALE = 1.25;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function ground(x, z) {
  const dome = 11 * Math.exp(-(((x + 6) / 92) ** 2 + ((z + 4) / 58) ** 2));
  const roll = 0.9 * Math.sin(x * 0.052 + 1) * Math.cos(z * 0.06 + 0.4);
  const r = Math.hypot(x, z);
  const far = smooth(90, 230, r) * (9 * Math.sin(x * 0.021 + 2) * Math.cos(z * 0.017) + 5 * Math.sin(x * 0.043 - z * 0.03) + 2);
  return dome + roll + far;
}
const lerpColor = (stops, t) => {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [a, ca] = stops[i - 1], [b, cb] = stops[i]; return new T.Color(ca).lerp(new T.Color(cb), (t - a) / (b - a)); }
  return new T.Color(stops.at(-1)[1]);
};
const lerpNum = (stops, t) => { for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [a, x] = stops[i - 1], [b, y] = stops[i]; return x + ((y - x) * (t - a)) / (b - a); } return stops.at(-1)[1]; };

const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float cloudShade(vec2 p,float t){ vec2 q=p*.017+vec2(t*.006,0.); return mix(.62,1.08,smoothstep(.32,.58,.6*vn(q)+.36*vn(q*2.3+4.))); }`;

export class World extends EventTarget {
  constructor(canvas, labels, { still = false } = {}) {
    super();
    this.canvas = canvas; this.labels = labels; this.still = still;
    this.small = Math.min(innerWidth, innerHeight) < 600;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    r.toneMapping = T.NeutralToneMapping;
    this.dpr = Math.min(devicePixelRatio || 1, this.small ? 1.5 : 1.75); r.setPixelRatio(this.dpr);
    this.scene = new T.Scene(); this.scene.fog = new T.Fog('#bcd8f4', 120, 420);
    this.camera = new T.PerspectiveCamera(42, 1, 0.5, 900);
    this.uni = { uT: { value: 0 }, uTop: { value: new T.Color() }, uLow: { value: new T.Color() }, uSun: { value: new T.Vector3() }, uSunC: { value: new T.Color() }, uNight: { value: 0 }, uCloud: { value: new T.Color() } };
    this.items = new Map(); this.shift = 0; this.time = 0; this.clock = performance.now();
    this.buildSky(); this.buildTerrain(); this.buildBattery();
    this.board = new T.Group(); this.scene.add(this.board);
    const c = (this.controls = new OrbitControls(this.camera, canvas));
    c.enableDamping = true; c.dampingFactor = 0.07; c.maxPolarAngle = 1.46; c.minPolarAngle = 0.25; c.minDistance = 9; c.maxDistance = 180; c.zoomSpeed = 0.7; c.rotateSpeed = 0.55; c.panSpeed = 0.7;
    c.addEventListener('start', () => { this.fly = null; this.dispatchEvent(new Event('grab')); });
    this.picking();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.setHour(null); this.resize();
    document.addEventListener('visibilitychange', () => this.run());
  }

  /* ---- sky and light ---- */
  buildSky() {
    this.sky = new T.Mesh(new T.SphereGeometry(600, 32, 20), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, uniforms: this.uni, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uT,uNight; uniform vec3 uTop,uLow,uSun,uSunC,uCloud; varying vec3 d; ${NOISE}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(uLow,uTop,pow(smoothstep(0.,.62,y),.62));
        float s=max(dot(v,uSun),0.); c+=uSunC*(pow(s,900.)*4.+pow(s,24.)*.22);
        if(uNight>.01&&v.y>0.){ vec2 g=vec2(atan(v.x,v.z)*90.,v.y*140.); vec2 i=floor(g); float r=h21(i); vec2 f=fract(g)-.5; c+=uNight*step(.988,r)*smoothstep(.3,.0,length(f))*(.6+.4*sin(uT*2.+r*900.)); }
        if(v.y>.015){ vec2 p=v.xz/(v.y+.16); vec2 q=p*.95+vec2(uT*.006,3.); float n=fbm(q+.6*vn(q*1.7)); float m=smoothstep(.5,.72,n)*smoothstep(.015,.13,v.y);
          float lit=clamp(1.15-(fbm(q+uSun.xz*.12+.2)-n)*2.2-smoothstep(.62,.95,n)*.32,.55,1.15); c=mix(c,uCloud*lit,m*.94); }
        gl_FragColor=vec4(c,1.); 
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.scene.add(this.sky);
    this.sun = new T.DirectionalLight('#fff', 3); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(this.small ? 1024 : 2048, this.small ? 1024 : 2048); s.bias = -0.0006; s.normalBias = 0.06; s.radius = 3;
    this.hemi = new T.HemisphereLight('#cfe4ff', '#5d7a35', 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.pmrem = new T.PMREMGenerator(this.renderer);
  }
  // hour: 0-24, or null to follow the clock
  setHour(hour) {
    this.hour = hour;
    const now = new Date(), h = hour ?? now.getHours() + now.getMinutes() / 60;
    const el = Math.sin(((h - 6) / 12) * Math.PI); // -1 midnight, 0 at 6 and 18, 1 noon
    const az = ((h - 12) / 12) * Math.PI;
    const night = 1 - smooth(-0.28, 0.02, el);
    this.night = night;
    const y = Math.max(0.16, el * 0.8 + 0.12);
    const u = this.uni;
    u.uSun.value.set(-Math.sin(az) * 0.8 * (night > 0.5 ? -1 : 1), night > 0.5 ? 0.55 : y, 0.42).normalize();
    u.uTop.value = lerpColor([[-1, '#050d2a'], [-0.3, '#0a1a48'], [-0.02, '#2c4f9e'], [0.25, '#2769d2'], [1, '#1a5fd8']], el);
    u.uLow.value = lerpColor([[-1, '#16265a'], [-0.3, '#2a3a78'], [-0.02, '#f0a36c'], [0.12, '#f6cf9e'], [0.35, '#b4d6f6'], [1, '#b9dcfa']], el);
    u.uSunC.value = lerpColor([[-1, '#9fb8ff'], [-0.15, '#a9bcff'], [0, '#ff9a55'], [0.3, '#fff0d0'], [1, '#ffffff']], el);
    u.uCloud.value = lerpColor([[-1, '#1c2a55'], [-0.25, '#2c3a70'], [0, '#ffc7a0'], [0.3, '#fffaf2'], [1, '#ffffff']], el);
    u.uNight.value = night;
    this.sun.color.copy(u.uSunC.value);
    this.sun.intensity = lerpNum([[-1, 0.9], [-0.2, 0.8], [0, 2.6], [0.3, 3.1], [1, 3.4]], el);
    this.hemi.intensity = lerpNum([[-1, 0.85], [-0.2, 1], [0.1, 1.3], [1, 1.1]], el);
    this.scene.fog.color.copy(u.uLow.value).lerp(u.uTop.value, 0.12);
    this.sun.position.copy(u.uSun.value).multiplyScalar(110); 
    const env = new T.Scene(); env.add(this.sky);
    this.env?.dispose(); this.env = this.pmrem.fromScene(env, 0.02, 1, 1000); this.scene.add(this.sky);
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.42;
    this.renderer.toneMappingExposure = lerpNum([[-1, 1.15], [0, 1.02], [1, 0.95]], el);
    this.leds?.forEach((m) => { m.emissiveIntensity = 0.5 + night * 3; });
    this.dirty = true;
  }

  /* ---- ground ---- */
  shadeGround(mat, extra = '') {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = this.uni.uT;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uT;\n${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\n${extra}\ndiffuseColor.rgb*=cloudShade(vW.xz,uT);`);
    };
    return mat;
  }
  buildTerrain() {
    const g = new T.PlaneGeometry(2, 2, 190, 190); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { // denser in the middle
      const f = (v) => Math.sign(v) * (60 * Math.abs(v) + 300 * Math.abs(v) ** 3.2);
      const x = f(p.getX(i)), z = f(p.getZ(i)); p.setXYZ(i, x, ground(x, z), z);
    }
    g.computeVertexNormals();
    const m = this.shadeGround(new T.MeshStandardMaterial({ color: '#fff', roughness: 1, envMapIntensity: 0.3 }),
      `float n1=fbm(vW.xz*.09), n2=vn(vW.xz*vec2(3.,9.)); diffuseColor.rgb=mix(vec3(.105,.25,.025),vec3(.27,.46,.05),n1*.9+n2*.22);`);
    const t = new T.Mesh(g, m); t.receiveShadow = true; this.scene.add(t);
  }
  buildGrass(mask) {
    if (this.grass) { this.scene.remove(this.grass); this.grass.geometry.dispose(); this.grass.material.dispose(); }
    const N = this.small ? 24000 : 70000, R = 58;
    const b = new T.BufferGeometry();
    b.setAttribute('position', new T.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, -0.03, 0.5, 0.05, 0.03, 0.5, 0.05, 0, 1, 0.2], 3));
    b.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    b.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const mat = new T.MeshStandardMaterial({ color: '#fff', roughness: 0.85, side: T.DoubleSide, envMapIntensity: 0.35 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = this.uni.uT;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT; attribute float tone; varying vec3 vC; ${NOISE}`)
        .replace('#include <begin_vertex>', `vec3 transformed=position; vec3 ip=instanceMatrix[3].xyz; float hh=position.y;
          float w=sin(uT*1.6+ip.x*.22+ip.z*.13)+.6*sin(uT*2.7+ip.z*.5); transformed.z+=w*.13*hh*hh; transformed.x+=w*.07*hh*hh;
          vC=mix(vec3(.08,.2,.015),mix(vec3(.24,.46,.04),vec3(.46,.62,.1),tone),.25+.75*hh)*cloudShade(ip.xz,uT);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb=vC;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    };
    const tone = new Float32Array(N); b.setAttribute('tone', new T.InstancedBufferAttribute(tone, 1));
    const mesh = new T.InstancedMesh(b, mat, N), o = new T.Object3D();
    let n = 0, s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let tries = 0; n < N && tries < N * 2; tries++) {
      const r = R * Math.pow(rnd(), 0.62), a = rnd() * 6.2832, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (mask(x, z)) continue;
      o.position.set(x, ground(x, z) - 0.03, z); o.rotation.set(0, rnd() * 6.28, 0);
      tone[n] = 0.45 + 0.2 * Math.sin(x * 0.13 + 2 * Math.sin(z * 0.09)) + 0.15 * Math.sin(z * 0.21 + x * 0.05) + 0.2 * rnd() - 0.1;
      const k = 0.55 + rnd() * 0.6; o.scale.set(1.4, k * (1 - 0.55 * smooth(40, R, r)), 1.4); o.updateMatrix(); mesh.setMatrixAt(n++, o.matrix);
    }
    mesh.count = this.bladeCount = n; mesh.receiveShadow = true; mesh.frustumCulled = false;
    this.grass = mesh; this.scene.add(mesh);
    if (this.trim) mesh.count = Math.floor(n * this.trim);
  }

  /* ---- the battery: one cell, one idea at a time ---- */
  buildBattery() {
    const g = new T.Group(), { add } = kit(g);
    const wrap = paint(1024, 512, (c, W, H) => {
      c.fillStyle = '#16202f'; c.fillRect(0, 0, W, H); c.fillStyle = '#e8792b'; c.fillRect(0, 0, W, 130);
      c.fillStyle = '#fff'; c.textAlign = 'center';
      for (const x of [W * 0.25, W * 0.75]) { c.font = '800 92px "Archivo Variable", sans-serif'; c.fillText('One idea', x, 270); c.fillText('at a time', x, 365); c.font = '600 44px "Archivo Variable", sans-serif'; c.fillText('5 V', x, 450); }
    });
    add(box(4.6, 0.5, 4.6), INK, [0, 0.1, 0]);
    add(cyl(1.75, 1.75, 0.3, 40), GOLD, [0, 0.5, 0], { metal: 0.65, rough: 0.25 });
    add(cyl(1.6, 1.6, 5.2, 48), '#fff', [0, 3.25, 0], { map: wrap, rough: 0.35, metal: 0.2, rot: [0, -1.571, 0] });
    this.band = add(cyl(1.64, 1.64, 0.22, 48), '#3b4557', [0, 5.95, 0], { glow: '#4dff8a', power: 0 });
    add(cyl(1.45, 1.6, 0.25, 48), '#cfd5dd', [0, 6.15, 0], { metal: 0.65, rough: 0.25 });
    add(cyl(0.55, 0.55, 0.5, 32), '#cfd5dd', [0, 6.5, 0], { metal: 0.65, rough: 0.25 });
    g.traverse((m) => { m.castShadow = m.receiveShadow = true; });
    g.position.y = ground(0, 0) - 0.05; this.battery = g; this.scene.add(g);
  }

  /* ---- ideas, pads, traces ---- */
  setIdeas(ideas, links = () => []) {
    const key = ideas.map((i) => `${i.slug}|${i.model}|${i.title}`).join('~');
    this.links = links;
    if (key !== this.layoutKey) { const known = this.layoutKey ? new Set(this.items.keys()) : null; this.layoutKey = key; this.layout(ideas, known); }
    ideas.forEach((i) => {
      const it = this.items.get(i.slug); it.idea = i; it.target = i.built;
      it.group.visible = true;
      it.label.dataset.status = i.status; it.label.querySelector('span').textContent = i.status === 'done' || !i.total ? { seed: 'seed', planned: 'planned', building: 'powered', done: 'done', shelved: 'shelved' }[i.status] : `${i.done}/${i.total}`;
      it.lw = 0; it.label.classList.toggle('dim', i.status === 'shelved');
      it.lead.material.color.set(i.status === 'shelved' ? '#7d8a5c' : '#ffb81f');
    });
    const on = ideas.find((i) => i.status === 'building');
    this.powered = on?.slug || null;
    this.band.material.emissiveIntensity = on ? 2.5 : 0;
    this.items.forEach((it) => { it.flow.visible = it.slug === this.powered; });
    this.dirty = true;
  }
  layout(ideas, known) {
    const cuts = new Map([...this.items].map(([k, it]) => [k, it.cut]));
    this.items.forEach((it) => { it.model.dispose(); it.label.remove(); });
    this.board.traverse((m) => { m.geometry?.dispose(); if (m.material && !m.material.shared) { m.material.map?.dispose(); m.material.dispose(); } });
    this.board.clear(); this.items.clear(); this.proxies = [];
    const spots = ideas.map((_, i) => { const r = 8.6 * Math.sqrt(i + 1.7), a = i * 2.39996 + 0.35; return { x: Math.round(Math.cos(a) * r), z: Math.round(Math.sin(a) * r) }; });
    const paths = autoroute({ x: 0, z: 0 }, spots);
    this.extent = Math.max(16, ...spots.map((p) => Math.hypot(p.x, p.z))) + 5;

    // Everything printed on the board also goes into a mask, so no grass grows over it.
    const S = 1024, span = 120, mc = document.createElement('canvas'); mc.width = mc.height = S;
    const m2 = mc.getContext('2d', { willReadFrequently: true }), px = (v) => ((v + span / 2) / span) * S;
    m2.lineJoin = m2.lineCap = 'round'; m2.lineWidth = (1.15 / span) * S; m2.strokeStyle = m2.fillStyle = '#fff';
    paths.forEach((p) => { m2.beginPath(); p.forEach((q, i) => m2[i ? 'lineTo' : 'moveTo'](px(q.x), px(q.z))); m2.stroke(); });
    const sq = (x, z, h) => m2.fillRect(px(x - h), px(z - h), (2 * h * S) / span, (2 * h * S) / span);
    sq(0, 0, 2.9); spots.forEach((s) => sq(s.x, s.z, 3.5));

    const gold = new T.MeshStandardMaterial({ color: '#ffb81f', metalness: 0.55, roughness: 0.34 });
    const padGeo = box(6.2, 0.7, 6.2), rimGeo = box(6.7, 0.5, 6.7);
    const mask = new T.MeshStandardMaterial({ color: '#0f5a34', roughness: 0.45, metalness: 0.1 });
    const leds = []; this.leds = leds;
    ideas.forEach((idea, i) => {
      const s = spots[i], y = ground(s.x, s.z), group = new T.Group();
      group.position.set(s.x, y, s.z); this.board.add(group);
      const rim = new T.Mesh(rimGeo, gold), pad = new T.Mesh(padGeo, mask); pad.position.y = 0.1; rim.position.y = 0.05;
      rim.receiveShadow = pad.receiveShadow = pad.castShadow = true; group.add(rim, pad);
      const led = new T.MeshStandardMaterial({ color: '#333', emissive: { done: '#4dff8a', building: '#4dff8a', shelved: '#552211' }[idea.status] || '#ffb52e', emissiveIntensity: 1 }); leds.push(led);
      const lm = new T.Mesh(box(0.5, 0.22, 0.3), led); lm.position.set(2.6, 0.5, 2.7); group.add(lm);
      const model = makeModel(idea); model.group.scale.setScalar(SCALE * 0.92); model.group.position.y = 0.45; group.add(model.group);
      // face the viewer
      model.group.rotation.y = Math.atan2(-s.x * 0.35, 40);
      const lead = this.ribbon(paths[i], 0.24, gold.clone(), 0.05); lead.material.emissive.set('#4a2d00'); this.board.add(lead);
      const flow = this.ribbon(paths[i], 0.3, new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: this.uni.uT }, polygonOffset: true, polygonOffsetFactor: -4,
        vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform float uT; varying vec2 u; void main(){ float f=fract(u.x*.16-uT*.9); float p=pow(f,6.); float e=1.-abs(u.y*2.-1.); gl_FragColor=vec4(mix(vec3(.2,1.,.5),vec3(1.),p),(p*1.1+.22)*e); }',
      }), 0.09); flow.visible = false; this.board.add(flow);
      const proxy = new T.Mesh(cyl(3.4, 3.4, model.height * SCALE + 1, 10), new T.MeshBasicMaterial({ visible: false })); proxy.position.y = (model.height * SCALE + 1) / 2; proxy.userData.slug = idea.slug; group.add(proxy); this.proxies.push(proxy);
      const label = document.createElement('button'); label.type = 'button'; label.className = 'tag3d'; label.innerHTML = '<b></b><span></span>'; label.firstChild.textContent = idea.title;
      label.addEventListener('click', () => this.dispatchEvent(new CustomEvent('open', { detail: idea.slug }))); this.labels.append(label);
      const fresh = known && !known.has(idea.slug);
      this.items.set(idea.slug, { slug: idea.slug, idea, group, model, lead, flow, label, x: s.x, z: s.z, y, cut: this.still ? idea.built : cuts.get(idea.slug) ?? 0, target: idea.built, drop: fresh && !this.still ? 26 : 0, vel: 0, dim: 0, tall: model.height * SCALE });
    });
    this.printText(m2, px, S / span);
    const d = m2.getImageData(0, 0, S, S).data;
    this.buildGrass((x, z) => { const a = Math.round(px(x)), b = Math.round(px(z)); return a >= 0 && b >= 0 && a < S && b < S && d[(b * S + a) * 4 + 3] > 40; });
    this.buildFlowers((x, z) => { const a = Math.round(px(x)), b = Math.round(px(z)); return a >= 0 && b >= 0 && a < S && b < S && d[(b * S + a) * 4 + 3] > 40; });
    const c = this.sun.shadow.camera, e = this.extent + 9; Object.assign(c, { left: -e, right: e, top: e, bottom: -e, near: 10, far: 230 }); c.updateProjectionMatrix();
  }
  // A strip that hugs the ground, with mitred corners
  ribbon(path, half, mat, lift) {
    const pts = [];
    path.forEach((p, i) => { if (!i) { pts.push({ ...p }); return; } const a = path[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 0.6)); for (let k = 1; k <= n; k++) pts.push({ x: a.x + ((p.x - a.x) * k) / n, z: a.z + ((p.z - a.z) * k) / n }); });
    const pos = [], uv = [], nor = [], idx = []; let len = 0;
    pts.forEach((p, i) => {
      const a = pts[i - 1] || p, b = pts[i + 1] || p;
      const dir = (u, v) => { const l = Math.hypot(v.x - u.x, v.z - u.z) || 1; return [(v.x - u.x) / l, (v.z - u.z) / l]; };
      let d1 = dir(a, p), d2 = dir(p, b); if (a === p) d1 = d2; if (b === p) d2 = d1;
      let nx = -(d1[1] + d2[1]), nz = d1[0] + d2[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const w = half / Math.max(0.5, nx * -d1[1] + nz * d1[0]);
      if (i) len += Math.hypot(p.x - a.x, p.z - a.z);
      for (const s of [1, -1]) { const x = p.x + nx * w * s, z = p.z + nz * w * s; pos.push(x, ground(x, z) + lift + 0.05, z); uv.push(len, s * 0.5 + 0.5); nor.push(0, 1, 0); }
      if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    mat.side = T.DoubleSide; const m = new T.Mesh(g, mat); m.receiveShadow = true; return m;
  }
  // Silkscreen lettering across the front of the hill
  printText(m2, px, k) {
    const w = 42, h = 10.5, cz = Math.min(this.extent + 3.5, 46);
    const draw = (c, W, H) => { c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `800 ${H * 0.66}px "Archivo Variable", sans-serif`; c.fontStretch = 'expanded'; c.fillText('3HSANN', W / 2, H * 0.6, W * 0.98); c.fontStretch = 'normal'; c.font = `600 ${H * 0.2}px "Archivo Variable", sans-serif`; c.fillText('idea board  rev D', W / 2, H * 0.9, W * 0.9); };
    const map = paint(2048, 512, draw); map.anisotropy = 8;
    const g = new T.PlaneGeometry(w, h, 60, 16); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i) + cz; p.setXYZ(i, x, ground(x, z) + 0.14, z); }
    g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4 })); m.receiveShadow = true; this.board.add(m);
    m2.save(); m2.translate(px(-w / 2), px(cz - h / 2)); draw(m2, w * k, h * k);
    m2.lineWidth = 0.35 * k; m2.restore();
  }
  // Yellow flowers by day, small lamps by night
  buildFlowers(mask) {
    const mat = new T.MeshStandardMaterial({ color: '#ffd92e', emissive: '#ffc21a', emissiveIntensity: 0.4 }); this.leds.push(mat);
    const m = new T.InstancedMesh(new T.IcosahedronGeometry(0.11, 0), mat, 260), o = new T.Object3D(); let s = 99; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0, t = 0; i < 260 && t < 3000; t++) { const r = 8 + 46 * Math.sqrt(rnd()), a = rnd() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r; if (mask(x, z)) continue; o.position.set(x, ground(x, z) + 0.62, z); o.scale.setScalar(0.7 + rnd()); o.updateMatrix(); m.setMatrixAt(i++, o.matrix); }
    m.frustumCulled = false; this.board.add(m); this.setLeds();
  }
  setLeds() { this.leds.forEach((m) => { m.emissiveIntensity = 0.5 + this.night * 3; }); }

  /* ---- camera ---- */
  home(instant) {
    this.selected = null;
    const e = this.extent, tall = this.camera.aspect < 0.8, d = (tall ? 5.7 : 2.5) * e;
    const t = new T.Vector3(0, ground(0, 0) + (tall ? 0 : 1.8), tall ? 7 : 6);
    this.go(new T.Vector3(e * 0.1, ground(0, 0) + d * 0.31, 5 + d * 0.93), t, instant, 2.2);
  }
  open(slug) {
    const it = this.items.get(slug); if (!it) return;
    this.selected = slug;
    const t = new T.Vector3(it.x, it.y + it.tall * 0.5, it.z), d = this.camera.aspect < 0.8 ? 25 : 19;
    this.go(new T.Vector3(it.x + d * 0.28, it.y + it.tall * 0.5 + d * 0.33, it.z + d * 0.9), t, false, 1.5);
  }
  go(pos, target, instant, secs) {
    if (instant || this.still) { this.camera.position.copy(pos); this.controls.target.copy(target); this.fly = null; this.controls.update(); this.dirty = true; return; }
    this.fly = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: target, k: 0, secs };
  }
  intro() {
    this.home(true); if (this.still) return;
    const p1 = this.camera.position.clone(), t1 = this.controls.target.clone();
    this.camera.position.set(-this.extent * 1.1, ground(0, 0) + 5, this.extent * 2.1); this.controls.target.set(8, ground(0, 0) + 9, 0);
    this.go(p1, t1, false, 3.4);
  }
  setShift(px, py = 0) { this.shiftTo = px; this.shiftY = py; }
  resize() {
    const w = this.canvas.parentElement.clientWidth || 1, h = this.canvas.parentElement.clientHeight || 1;
    this.w = w; this.h = h; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }
  picking() {
    const ray = new T.Raycaster(), v = new T.Vector2(); let down = null;
    const hit = (e) => { const b = this.canvas.getBoundingClientRect(); v.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(v, this.camera); return ray.intersectObjects(this.proxies || [], false)[0]?.object.userData.slug || null; };
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const s = hit(e); if (s) this.dispatchEvent(new CustomEvent('open', { detail: s })); } down = null; });
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) { this.hover = hit(e); this.canvas.style.cursor = this.hover ? 'pointer' : ''; } });
  }
  // Slugs that match a search, or null for no search
  setMatches(set) { this.matches = set; this.dirty = true; }

  /* ---- frame ---- */
  run() {
    cancelAnimationFrame(this.raf);
    if (this.paused || document.hidden) return;
    this.clock = performance.now();
    const loop = (now) => { this.raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - this.clock) / 1000); this.clock = now; this.frame(dt); this.pace(dt); };
    this.raf = requestAnimationFrame(loop);
  }
  pause(p) { this.paused = p; this.run(); }
  // Give up resolution, then grass, when the machine cannot keep up
  pace(dt) {
    if (this.still) return;
    this.slow = (this.slow ?? 0.016) * 0.96 + dt * 0.04; this.n = (this.n || 0) + 1;
    if (this.n > 45 && this.slow > 0.024) { this.n = 0; if (this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.4); this.renderer.setPixelRatio(this.dpr); this.resize(); } else if ((this.trim ?? 1) > 0.25) { this.trim = (this.trim ?? 1) * 0.6; this.grass.count = Math.floor(this.bladeCount * this.trim); } }
  }
  frame(dt) {
    if (this.still) dt = Math.min(dt, 0.05);
    if (!this.still) { this.time += dt; this.uni.uT.value = this.time; }
    const ease = (a, b, k) => a + (b - a) * (this.still ? 1 : 1 - Math.exp(-dt * k));
    if (this.fly) {
      const f = this.fly; f.k = Math.min(1, f.k + dt / f.secs); const e = f.k < 0.5 ? 4 * f.k ** 3 : 1 - (-2 * f.k + 2) ** 3 / 2;
      this.camera.position.lerpVectors(f.p0, f.p1, e); this.camera.position.y += Math.sin(e * Math.PI) * Math.min(5, f.p0.distanceTo(f.p1) * 0.08);
      this.controls.target.lerpVectors(f.t0, f.t1, e); if (f.k >= 1) this.fly = null;
    }
    const t = this.controls.target, R = this.extent + 12; t.x = Math.max(-R, Math.min(R, t.x)); t.z = Math.max(-R, Math.min(R, t.z)); t.y = Math.max(ground(t.x, t.z) - 2, Math.min(ground(t.x, t.z) + 12, t.y));
    this.controls.update();
    const c = this.camera.position, gy = ground(c.x, c.z) + 1.6; if (c.y < gy) c.y = gy;
    this.shift = ease(this.shift, this.shiftTo || 0, 5); this.shY = ease(this.shY || 0, this.shiftY || 0, 5);
    if (Math.abs(this.shift) > 0.5 || Math.abs(this.shY) > 0.5) this.camera.setViewOffset(this.w, this.h, this.shift, this.shY, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.camera.updateMatrixWorld();
    this.items.forEach((it) => {
      if (it.drop > 0) { it.vel += 60 * dt; it.drop = Math.max(0, it.drop - it.vel * dt); if (!it.drop) it.squash = 1; }
      it.squash = ease(it.squash || 0, 0, 7);
      it.model.group.position.y = 0.45 + it.drop; it.model.group.scale.y = SCALE * 0.92 * (1 - 0.35 * it.squash);
      it.cut = Math.abs(it.cut - it.target) < 0.001 ? it.target : ease(it.cut, it.target, 1.8);
      it.model.setCut(it.cut, it.y + 0.45 + it.drop, SCALE * 0.92);
      if (!this.still && (it.idea.status === 'done' || it.idea.status === 'building' || it.slug === this.selected)) it.model.tick?.(this.time + it.x);
    });
    if (this.powered) this.band.material.emissiveIntensity = 2.2 + Math.sin(this.time * 3) * 0.6;
    this.tickN = (this.tickN || 0) + 1; this.renderer.shadowMap.autoUpdate = false; if (this.still || this.dirty || this.tickN % 4 === 0) this.renderer.shadowMap.needsUpdate = true;
    this.dirty = false; this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }
  placeLabels() {
    const v = new T.Vector3(), rects = [];
    const all = [...this.items.values()].map((it) => { v.set(it.x, it.y + it.tall + 1.3 + it.drop, it.z).project(this.camera); return { it, x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, z: v.z }; }).sort((a, b) => a.z - b.z);
    for (const { it, x, y, z } of all) {
      const off = z > 1 || x < -60 || x > this.w + 60 || y < 50 || y > this.h || this.selected === it.slug;
      const miss = this.matches && !this.matches.has(it.slug);
      const w = (it.lw ||= it.label.offsetWidth), box = [x - w / 2, y - 30, x + w / 2, y];
      const hits = () => rects.some((r) => box[0] < r[2] + 4 && box[2] > r[0] - 4 && box[1] < r[3] + 3 && box[3] > r[1] - 3);
      let up = 0; if (!off) while (up < 3 && hits()) { up++; box[1] -= 33; box[3] -= 33; }
      const hot = this.hover === it.slug || this.matches?.has(it.slug) || it.label === document.activeElement;
      const clash = !hot && up === 3 && hits();
      if (!off && !clash) rects.push(box);
      it.label.classList.toggle('hide', off); it.label.classList.toggle('faint', !off && (clash || !!miss)); it.label.classList.toggle('hot', !!hot);
      it.label.style.transform = `translate(${x.toFixed(1)}px,${(y - up * 33).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
}
