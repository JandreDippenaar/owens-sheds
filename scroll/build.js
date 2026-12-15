import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ramp = (x, a, b) => clamp((x - a) / (b - a));
const smooth = (x, a, b) => { const t = ramp(x, a, b); return t * t * (3 - 2 * t); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 800;

let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); }
catch { document.body.classList.add("flat"); throw new Error("WebGL is not available, showing the text version"); }
document.body.prepend(renderer.domElement);
renderer.domElement.setAttribute("aria-hidden", "true");
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;

const PAPER = new THREE.Color("#f8f9fa"), SKY = new THREE.Color("#b9dcf4"), INK = 0x101418;
const raw = c => { const s = c.clone().convertLinearToSRGB(); return V(s.r, s.g, s.b); };
const scene = new THREE.Scene();
scene.background = PAPER.clone();
const camera = new THREE.PerspectiveCamera(28, 1, .5, 260);

const hemi = new THREE.HemisphereLight(0xe4f1ff, 0xb5ab92, 2.3);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.5);
sun.position.set(-5.5, 7, 7.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .015;
const lamp = new THREE.PointLight(0xffdcae, 0, 4.2, 1.4);
lamp.position.set(.1, 1.9, 0);
scene.add(hemi, sun, lamp);

/* ---------- Materials: every part is paper until it gets painted ---------- */
const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`;

const KIND = {
  clad:     { color: "#b8683f", wood: 1 },
  trim:     { color: "#d39a62", wood: 1 },
  door:     { color: "#dcb582", wood: 1 },
  timber:   { color: "#d2ad7e", wood: 1 },
  concrete: { color: "#a9adb0", wood: 0 },
  roof:     { color: "#c3ccd2", wood: 0, rough: .42, metal: .25 },
  glass:    { color: "#5f8aa6", wood: 0, rough: .08, metal: .1 },
  steel:    { color: "#59636b", wood: 0, rough: .35, metal: .5 },
};

function makeMaterial(kind) {
  const k = KIND[kind];
  const m = new THREE.MeshStandardMaterial({
    color: k.color, roughness: k.rough ?? .82, metalness: k.metal ?? 0,
    side: kind === "roof" ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2,
  });
  const u = { uPaint: { value: 0 }, uSeed: { value: rand() * 50 }, uWood: { value: k.wood }, uPaper: { value: raw(PAPER) } };
  m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aP; attribute float aU; varying vec3 vP; varying float vU; varying vec3 vWN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = aP; vU = aU; vWN = mat3(modelMatrix) * objectNormal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uPaint, uSeed, uWood; uniform vec3 uPaper; varying vec3 vP; varying float vU; varying vec3 vWN;${NOISE}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float across = vP.y + vP.z;
        float bend = vn(vec2(vP.x * 1.3 + uSeed, uSeed)) * .05;
        float grain = vn(vec2(vP.x * 2.2 + uSeed * 3., (across + bend) * 95.));
        float broad = vn(vec2(vP.x * .9 + uSeed, (across + bend) * 22. + uSeed));
        vec2 kc = vec2((vP.x + uSeed) * 1.4, uSeed); float cell = floor(kc.x);
        vec2 kd = vec2((fract(kc.x) - .5) / 1.4, across - (h21(vec2(cell, uSeed)) - .5) * .07);
        float knot = step(.55, h21(vec2(cell, uSeed + 3.))) * (1. - smoothstep(.006, .02, length(kd * vec2(.7, 1.))));
        float tone = mix(1., .72 + .3 * grain + .22 * broad, uWood) * mix(1., .86 + .26 * h21(vec2(uSeed, 1.7)), uWood);
        diffuseColor.rgb *= tone * (1. - .55 * knot * uWood);`)
      .replace("#include <dithering_fragment>", `#include <dithering_fragment>
        float bristle = (vn(vec2((vP.y + vP.z) * 110., uSeed)) - .5) * .14;
        float front = uPaint * 1.3 - .15 + bristle;
        float m = 1. - smoothstep(front - .05, front + .012, vU);
        if (uPaint <= 0.) m = 0.; if (uPaint >= 1.) m = 1.;
        vec3 n = normalize(vWN);
        vec3 plain = uPaper * (1. - .085 * abs(n.x) - .05 * max(0., -n.z) - .12 * max(0., -n.y));
        gl_FragColor.rgb = mix(plain, gl_FragColor.rgb, m);`);
  };
  m.customProgramCacheKey = () => "shed-part";
  return m;
}

/* ---------- Parts ---------- */
const parts = [], shed = new THREE.Group();
scene.add(shed);

// geo is modelled where it ends up. t = [start, end] in page progress, from = where it flies in from.
function add(geo, kind, t, from, { spin = null, parent = shed, pivot = null } = {}) {
  if (geo.index) geo = geo.toNonIndexed();
  if (pivot) geo.translate(-pivot.x, -pivot.y, -pivot.z);
  geo.computeBoundingBox();
  const c = geo.boundingBox.getCenter(V()), size = geo.boundingBox.getSize(V());
  geo.translate(-c.x, -c.y, -c.z);
  const ax = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2, o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
  const pos = geo.attributes.position, aP = [], aU = [], L = size.getComponent(ax);
  for (let i = 0; i < pos.count; i++) {
    const q = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    aP.push(q[ax], q[o1], q[o2]);
    aU.push(ax === 1 ? .5 - q[ax] / L : .5 + q[ax] / L);
  }
  geo.setAttribute("aP", new THREE.Float32BufferAttribute(aP, 3));
  geo.setAttribute("aU", new THREE.Float32BufferAttribute(aU, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, makeMaterial(kind));
  mesh.castShadow = mesh.receiveShadow = true;
  const line = new LineSegments2(
    new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, 24)),
    new LineMaterial({ color: INK, linewidth: small ? 1.1 : 1.35, transparent: true, depthWrite: false }));
  mesh.add(line);
  mesh.position.copy(c);
  parent.add(mesh);
  parts.push({ mesh, line, home: c.clone(), y: c.y, t, from, spin, paint: [0, 1] });
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const W = 3, D = 3, P = .14;                 // metres; P is the visible height of a cladding board
const HF = 16 * P, HB = 14 * P;              // front is taller, so the roof drains to the back
const BLOCK = .19, BEAR = .07, JOIST = .05, FLOOR = .022, Y0 = BLOCK + BEAR + JOIST + FLOOR;
const heightAt = z => HB + (HF - HB) * (z + D / 2) / D;

// Each wall works in (u along, v up, o outward) and maps to the world
const WALL = {
  front: { map: (u, v, o) => [u, Y0 + v, D / 2 + o], top: () => HF, half: W / 2, out: V(0, 0, 1) },
  back:  { map: (u, v, o) => [-u, Y0 + v, -D / 2 - o], top: () => HB, half: W / 2, out: V(0, 0, -1) },
  right: { map: (u, v, o) => [W / 2 + o, Y0 + v, -u], top: u => heightAt(-u), half: D / 2, out: V(1, 0, 0) },
  left:  { map: (u, v, o) => [-W / 2 - o, Y0 + v, u], top: u => heightAt(u), half: D / 2, out: V(-1, 0, 0) },
};

// Flat piece on a wall, trimmed to the roof slope. inner/outer give its depth at height v.
function wallPiece(wall, u0, u1, v0, v1, inner, outer) {
  const poly = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], gap = ([u, v]) => wall.top(u) - v, out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % 4], ga = gap(a), gb = gap(b);
    if (ga >= -1e-6) out.push(a);
    if ((ga > 1e-6 && gb < -1e-6) || (ga < -1e-6 && gb > 1e-6)) { const t = ga / (ga - gb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  if (out.length < 3 || Math.max(...out.map(p => p[1])) - v0 < .02) return null;
  const F = out.map(([u, v]) => wall.map(u, v, outer(v))), B = out.map(([u, v]) => wall.map(u, v, inner)), tri = [], n = out.length;
  for (let i = 1; i < n - 1; i++) tri.push(F[0], F[i], F[i + 1], B[0], B[i + 1], B[i]);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri.push(F[i], B[i], B[j], F[i], B[j], F[j]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flat(), 3));
  return g;
}
// Spread n pieces over [a, b]; span is the share of that time each piece takes to land
const slot = (i, n, a, b, span = .3) => { const len = (b - a) * span, s = a + (b - a - len) * (n > 1 ? i / (n - 1) : 0); return [s, s + len]; };

/* Blocks */
{ const xs = [-1.3, 0, 1.3], zs = [-1.4, 0, 1.4]; let i = 0;
  for (const z of zs) for (const x of xs) add(box(.39, BLOCK, .19, x, BLOCK / 2, z), "concrete", slot(i++, 9, .065, .145), V(0, 1.6, 0), { spin: V(.5, .6, .2) }); }

/* Floor */
[-1.4, 0, 1.4].forEach((z, i) => add(box(W, BEAR, .1, 0, BLOCK + BEAR / 2, z), "timber", slot(i, 3, .15, .19, .5), V(-2.6, .5, 0)));
for (let i = 0; i < 7; i++) add(box(.045, JOIST, D, -1.4775 + i * .4925, BLOCK + BEAR + JOIST / 2, 0), "timber", slot(i, 7, .18, .225, .4), V(0, .8, 1.8));
for (let i = 0; i < 20; i++) add(box(W, FLOOR, D / 20 - .006, 0, Y0 - FLOOR / 2, -D / 2 + (i + .5) * D / 20), "timber", slot(i, 20, .215, .28, .3), V(0, 1.1, .5), { spin: V(.5, 0, 0) });

/* Openings on the front wall */
const DOOR = { u0: .48, u1: 1.3, v1: 14 * P }, WIN = { u0: -.98, u1: -.22, v0: 7 * P, v1: 12 * P };

/* Frame */
{ const S = .05, IN = -.075, list = [];
  const stud = (w, u, v0 = 0, v1 = 9) => list.push([w, wallPiece(WALL[w], u - S / 2, u + S / 2, v0, v1, IN, () => 0)]);
  const rail = (w, u0, u1, v) => list.push([w, wallPiece(WALL[w], u0, u1, v, v + S, IN, () => 0)]);
  const e = W / 2 - S / 2;
  rail("back", -W / 2, W / 2, 0); [-e, -.75, 0, .75, e].forEach(u => stud("back", u)); rail("back", -W / 2, W / 2, HB - S);
  for (const w of ["left", "right"]) { rail(w, -D / 2 + .08, D / 2 - .08, 0); [-.75, 0, .75].forEach(u => stud(w, u)); }
  rail("front", -W / 2, DOOR.u0, 0);
  [-e, WIN.u0 - S / 2, WIN.u1 + S / 2, DOOR.u0 - S / 2, DOOR.u1 + S / 2, e].forEach(u => stud("front", u));
  rail("front", WIN.u0, WIN.u1, WIN.v0 - S); rail("front", WIN.u0, WIN.u1, WIN.v1); rail("front", DOOR.u0, DOOR.u1, DOOR.v1); rail("front", -W / 2, W / 2, HF - S);
  // sloping top plates on the side walls
  for (const x of [-1, 1]) {
    const g = box(.075, S, Math.hypot(D, HF - HB) - .02, 0, 0, 0).toNonIndexed();
    g.rotateX(-Math.atan2(HF - HB, D)); g.translate(x * (W / 2 - .0375), Y0 + (HF + HB) / 2 - S * .6, 0);
    list.push([x < 0 ? "left" : "right", g]);
  }
  list.forEach(([w, g], i) => add(g, "timber", slot(i, list.length, .285, .425, .22), WALL[w].out.clone().multiplyScalar(.9).add(V(0, 1.3, 0)), { spin: V(WALL[w].out.z * .35, 0, -WALL[w].out.x * .35) })); }

/* Cladding: rises around the shed one course at a time */
{ const list = [];
  for (let r = 0; r < 16; r++) for (const name of ["back", "left", "right", "front"]) {
    const wall = WALL[name], v0 = r * P, v1 = v0 + P + .012, runs = [];
    if (name === "front") {
      const cuts = [];
      if (v0 >= WIN.v0 - .001 && v0 < WIN.v1 - .001) cuts.push([WIN.u0, WIN.u1]);
      if (v0 < DOOR.v1 - .001) cuts.push([DOOR.u0, DOOR.u1]);
      let u = -wall.half; for (const [a, b] of cuts) { runs.push([u, a]); u = b; } runs.push([u, wall.half]);
    } else runs.push([-wall.half, wall.half]);
    for (const [a, b] of runs) {
      const g = wallPiece(wall, a, b, v0, v1, .001, v => .03 - .02 * (v - v0) / P);
      if (g) list.push([name, g]);
    }
  }
  list.forEach(([w, g], i) => add(g, "clad", slot(i, list.length, .425, .59, .12), WALL[w].out.clone().multiplyScalar(1.5).add(V(0, .25, 0)), { spin: V(WALL[w].out.z * .5, 0, -WALL[w].out.x * .5) }));
  // corner posts cover the board ends
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, z], i) => { const h = (z > 0 ? HF : HB) + .02;
    add(box(.1, h, .1, x * (W / 2 + .005), Y0 + h / 2 - .02, z * (D / 2 + .005)), "trim", slot(i, 4, .57, .605, .5), V(x * .5, 1.6, z * .5)); }); }

/* Window */
{ const w = WALL.front, T = .085, o = () => .055, t = i => slot(i, 5, .6, .645, .4);
  const { u0, u1, v0, v1 } = WIN;
  add(wallPiece(w, u0, u1, v0, v1, -.03, () => -.02), "glass", t(0), V(0, 0, 1.6));
  [[u0 - T, u0 + .012, v0 - T, v1 + T], [u1 - .012, u1 + T, v0 - T, v1 + T], [u0, u1, v0 - T, v0 + .012], [u0, u1, v1 - .012, v1 + T]]
    .forEach((q, i) => add(wallPiece(w, ...q, -.03, o), "trim", t(i + 1), V([-.8, .8, 0, 0][i], [0, 0, -.6, .6][i], .9)));
  add(wallPiece(w, (u0 + u1) / 2 - .02, (u0 + u1) / 2 + .02, v0, v1, -.03, () => .02), "trim", [.63, .65], V(0, 0, .8)); }

/* Door, hung on its own pivot so it can swing open at the end */
const hinge = V(DOOR.u0 + .01, 0, D / 2 + .012), door = new THREE.Group();
door.position.copy(hinge); shed.add(door);
{ const w = WALL.front, n = 6, a = DOOR.u0 + .01, step = (DOOR.u1 - DOOR.u0 - .02) / n, o = { parent: door, pivot: hinge };
  for (let i = 0; i < n; i++) add(wallPiece(w, a + i * step + .002, a + (i + 1) * step - .002, .015, DOOR.v1 - .01, 0, () => .026), "door", slot(i, n, .638, .675, .35), V(0, 1.2, .6), o);
  const b = (u0, u1, v) => wallPiece(w, u0, u1, v, v + .09, -.024, () => -.001);
  [.2, .92, 1.64].forEach((v, i) => add(b(a + .04, DOOR.u1 - .05, v), "door", slot(i, 3, .668, .682, .6), V(0, 0, 1), o));
  add(wallPiece(w, DOOR.u1 - .2, DOOR.u1 - .03, 1.0, 1.035, .027, () => .045), "steel", [.68, .692], V(.5, 0, .5), o);
  add(wallPiece(w, DOOR.u1 - .13, DOOR.u1 - .1, .97, 1.065, .027, () => .055), "steel", [.684, .694], V(0, 0, .6), o); }

/* Roof: purlins, then ribbed sheets that follow the slope */
{ const slope = Math.atan2(HF - HB, D), over = .22, len = (D + over * 2) / Math.cos(slope), mid = Y0 + (HF + HB) / 2;
  const place = g => { g.rotateX(-slope); g.translate(0, mid, 0); return g; };
  [-1.4, -.47, .47, 1.4].forEach((z, i) => add(place(box(W + .16, .05, .05, 0, .03, z).toNonIndexed()), "timber", slot(i, 4, .695, .725, .5), V(0, 1.2, 0)));
  const sheets = 4, total = W + .3, sw = total / sheets, ribs = 5, hgt = .035, y = .06;
  for (let s = 0; s < sheets; s++) {
    const x0 = -total / 2 + s * sw, r = sw / ribs, prof = [];
    for (let i = 0; i < ribs; i++) prof.push([x0 + i * r, 0], [x0 + (i + .5) * r, 0], [x0 + (i + .62) * r, hgt], [x0 + (i + .88) * r, hgt]);
    prof.push([x0 + sw, 0]);
    const tri = [];
    for (let i = 0; i < prof.length - 1; i++) { const [a, ya] = prof[i], [b, yb] = prof[i + 1], A = [a, y + ya, len / 2], B = [b, y + yb, len / 2], C = [b, y + yb, -len / 2], E = [a, y + ya, -len / 2]; tri.push(A, B, C, A, C, E); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(tri.flat(), 3));
    add(place(g), "roof", slot(s, sheets, .72, .8, .42), V(0, 1.9, 1.3), { spin: V(.22, 0, 0) });
  } }

/* Staining order: top course first, working down, with a little overlap */
{ const order = [...parts].sort((a, b) => b.y - a.y);
  order.forEach((p, i) => p.paint = slot(i, order.length, .8, .925, .2)); }

/* ---------- The plan: string line, openings and dimensions ---------- */
const plan = new THREE.Group(); scene.add(plan);
const planLine = new LineMaterial({ color: INK, linewidth: small ? 1.5 : 2, transparent: true });
const dimLine = new LineMaterial({ color: INK, linewidth: 1.1, transparent: true });
const seg = (pts, mat) => { const g = new LineSegmentsGeometry(); g.setPositions(pts.flat()); plan.add(new LineSegments2(g, mat)); };
{ const y = .006, h = W / 2, e = h + .42, k = .07;
  seg([[-h, y, -h], [h, y, -h], [h, y, -h], [h, y, h], [h, y, h], [-h, y, h], [-h, y, h], [-h, y, -h]], planLine);
  // door swing and window, drawn the way a plan shows them
  const a = []; for (let i = 0; i < 14; i++) for (const j of [i, i + 1]) { const t = j / 14 * Math.PI / 2, r = DOOR.u1 - DOOR.u0; a.push([DOOR.u0 + Math.cos(t) * r, y, h + Math.sin(t) * r]); }
  seg([...a, [DOOR.u0, y, h], [DOOR.u0, y, h + DOOR.u1 - DOOR.u0], [WIN.u0, y, h - .08], [WIN.u1, y, h - .08], [WIN.u0, y, h], [WIN.u0, y, h - .08], [WIN.u1, y, h], [WIN.u1, y, h - .08]], dimLine);
  seg([[-h, y, -e], [h, y, -e], [-h, y, -e - k], [-h, y, -h - .1], [h, y, -e - k], [h, y, -h - .1], [-h - k, y, -e + k], [-h + k, y, -e - k], [h - k, y, -e + k], [h + k, y, -e - k],
       [-e, y, -h], [-e, y, h], [-e - k, y, -h], [-h - .1, y, -h], [-e - k, y, h], [-h - .1, y, h], [-e - k, y, -h + k], [-e + k, y, -h - k], [-e - k, y, h + k], [-e + k, y, h - k]], dimLine); }
const labels = [];
function label(text, x, z, turn) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d"); g.fillStyle = "#f8f9fa"; g.fillRect(0, 0, 256, 128); g.fillStyle = "#101418"; g.font = "700 76px Archivo, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 68);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.62, .31), new THREE.MeshBasicMaterial({ map: tx, transparent: true, toneMapped: false }));
  m.rotation.set(-Math.PI / 2, 0, turn); m.position.set(x, .012, z); m.renderOrder = 2; plan.add(m); labels.push(m);
}

/* ---------- The world that arrives with the colour ---------- */
const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#86ad55", roughness: 1 }));
ground.receiveShadow = true; scene.add(ground);
const gu = { uG: { value: 0 }, uPaper: { value: raw(PAPER) }, uSky: { value: raw(SKY) } };
ground.material.onBeforeCompile = s => {
  Object.assign(s.uniforms, gu);
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvG = position.xz;");
  s.fragmentShader = s.fragmentShader
    .replace("#include <common>", `#include <common>\nvarying vec2 vG; uniform float uG; uniform vec3 uPaper, uSky;${NOISE}`)
    .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= .78 + .3 * vn(vG * .7) + .16 * vn(vG * 9.);")
    .replace("#include <dithering_fragment>", `#include <dithering_fragment>
      float r = length(vG), edge = uG * 26. + (vn(vG * 1.6) - .5) * 1.6 * step(.001, uG);
      vec3 far = mix(uPaper, uSky, uG);
      float grow = smoothstep(.9, 1., uG); // once the colour has spread past the view, let it reach the horizon
      vec3 land = mix(gl_FragColor.rgb, far, smoothstep(25., 118., r));
      gl_FragColor.rgb = mix(far, land, max(grow, 1. - smoothstep(edge - 1.4, edge, r)) * step(.001, uG));`);
};

const blades = small ? 18000 : 48000, tuft = new THREE.BufferGeometry();
tuft.setAttribute("position", new THREE.Float32BufferAttribute([-.008, 0, 0, .008, 0, 0, .004, 1, .02], 3));
tuft.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
const grass = new THREE.InstancedMesh(tuft, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), blades);
{ const o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < blades;) {
    const a = rand() * 6.283, r = 1 + Math.pow(rand(), .6) * 11, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 1.48 && Math.abs(z) < 1.48) continue;
    o.position.set(x, 0, z); o.rotation.set((rand() - .5) * .7, rand() * 6.283, (rand() - .5) * .7); o.scale.set(1, .03 + rand() * .06, 1); o.updateMatrix();
    grass.setMatrixAt(i, o.matrix); grass.setColorAt(i, c.setHSL(.235 + rand() * .035, .36 + rand() * .1, .4 + rand() * .12)); i++;
  } }
grass.material.onBeforeCompile = s => { s.uniforms.uG = gu.uG;
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat gr = length(instanceMatrix[3].xz); transformed *= smoothstep(0., 1., (uG * 26. - gr) / 5.);");
  s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);"); }; // light both faces alike
grass.frustumCulled = false; scene.add(grass);

// A flat-topped mountain on the horizon, for Cape Town
const ridge = [[-60, -6], [-60, 0], [-40, 1.2], [-34, 2.1], [-30, 4.6], [-27.5, 3.1], [-23, 3.6], [-20, 6.2], [-17.5, 7.4], [-10, 7.7], [0, 7.55], [9, 7.8], [15, 7.5], [17, 6.1], [20, 4.4], [23, 4.1], [26, 5.9], [28, 4.2], [33, 2.2], [40, 1.1], [60, 0], [60, -6]];
const mountain = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(ridge.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ color: "#93b9d3", transparent: true, opacity: 0, toneMapped: false }));
scene.add(mountain);

/* ---------- Camera: starts above the plan, ends at eye level ---------- */
// progress, angle around, angle up, distance, height looked at
const KEYS = [[0, 0, 89, 1.16, 0], [.05, 4, 80, 1.14, 0], [.12, 32, 34, .98, .25], [.22, 38, 33, .94, .3], [.3, 22, 20, 1, .9], [.42, -34, 16, 1.02, 1.15], [.55, -16, 13, 1, 1.2], [.65, 14, 8, .9, 1.2], [.76, 36, 30, 1.04, 1.25], [.86, 34, 15, .98, 1.25], [.95, 27, 5, .98, 1.25], [1, 24, 2.6, .94, 1.25]];
function at(p) {
  let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
  const a = KEYS[Math.max(0, i - 1)], b = KEYS[i], c = KEYS[i + 1], d = KEYS[Math.min(KEYS.length - 1, i + 2)], h = c[0] - b[0], t = clamp((p - b[0]) / h), t2 = t * t, t3 = t2 * t;
  return [1, 2, 3, 4].map(k => {
    const m0 = (c[k] - a[k]) / (c[0] - a[0] || 1) * h, m1 = (d[k] - b[k]) / (d[0] - b[0] || 1) * h;
    return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m1;
  });
}
let fit = 10, vw = 0, vh = 0, wide = true;
function resize() {
  const w = innerWidth, h = renderer.domElement.clientHeight || innerHeight;
  if (w === vw && Math.abs(h - vh) < 2) return;
  vw = w; vh = h;
  renderer.setSize(w, h, false);
  wide = w > 800;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
  camera.aspect = w / h;
  fit = Math.max(5.7 / (tan * camera.aspect * (wide ? .6 : 1)), 4.9 / (tan * (wide ? .86 : .62)));
}

/* ---------- Everything is a function of scroll progress ---------- */
const steps = [...document.querySelectorAll(".step")].map(el => ({ el, at: el.dataset.at.split(" ").map(Number) }));
const tape = document.getElementById("tape"), mark = document.getElementById("mark"), clock = mark.querySelector("output"), MINUTES = 150;
for (let m = 0; m <= MINUTES; m += 10) {
  const i = document.createElement("i"); i.style.left = `${m / MINUTES * 100}%`; if (m % 60 === 0) i.className = "h"; tape.append(i);
}

const ease = k => 1 - Math.pow(1 - k, 3), rad = THREE.MathUtils.degToRad;
function update(p) {
  const colour = p > .795;
  for (const q of parts) {
    const k = ramp(p, q.t[0], q.t[1]), away = (1 - ease(k)) * (calm ? .12 : 1);
    q.mesh.visible = k > 0;
    if (!q.mesh.visible) continue;
    q.mesh.position.copy(q.home).addScaledVector(q.from, away);
    if (q.spin) q.mesh.rotation.set(q.spin.x * away, q.spin.y * away, q.spin.z * away);
    const c = colour ? ramp(p, q.paint[0], q.paint[1]) : 0;
    q.mesh.material.userData.u.uPaint.value = c;
    q.line.material.opacity = Math.min(1, k * 4) * (1 - c * .68);
  }
  const g = smooth(p, .87, .975), a = gu.uPaper.value, b = gu.uSky.value;
  gu.uG.value = g; grass.visible = g > 0;
  scene.background.setRGB(a.x + (b.x - a.x) * g, a.y + (b.y - a.y) * g, a.z + (b.z - a.z) * g, THREE.SRGBColorSpace);
  mountain.material.opacity = smooth(p, .92, .985);
  mountain.visible = mountain.material.opacity > 0;

  planLine.opacity = 1 - smooth(p, .24, .3);
  dimLine.opacity = 1 - smooth(p, .1, .16);
  labels.forEach(l => l.material.opacity = dimLine.opacity);
  plan.visible = p < .3;

  door.rotation.y = -smooth(p, .945, .995) * 1.75;
  lamp.intensity = smooth(p, .94, 1) * 3.2;

  const [az, el, dist, ty] = at(p), A = rad(az), E = rad(el), r = fit * dist, fa = rad(24);
  camera.position.set(Math.sin(A) * Math.cos(E) * r, ty + Math.sin(E) * r, Math.cos(A) * Math.cos(E) * r);
  camera.lookAt(0, ty, 0);
  camera.setViewOffset(vw, vh, wide ? -vw * .165 : 0, vh * ((wide ? .02 : -.1) - smooth(p, .9, 1) * (wide ? .13 : .05)), vw, vh);
  const off = wide ? -31 : 0; // beside the shed on wide screens, behind it on phones
  mountain.position.set(-Math.sin(fa) * 110 + Math.cos(fa) * off, 0, -Math.cos(fa) * 110 - Math.sin(fa) * off); mountain.rotation.y = fa; mountain.scale.set(wide ? .8 : 1, wide ? .85 : 1, 1);

  for (const s of steps) {
    const [from, to] = s.at, o = (from === 0 ? 1 : ramp(p, from - .012, from + .008)) * (1 - ramp(p, to - .008, to + .012));
    s.el.style.opacity = o; s.el.style.visibility = o > .01 ? "visible" : "hidden";
  }
  const m = ramp(p, .06, .95), min = Math.round(m * MINUTES / 5) * 5;
  mark.style.transform = `translateX(${m * 100}%)`;
  mark.classList.toggle("flip", m > .5);
  clock.textContent = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;

  tape.style.opacity = 1 - smooth(p, .935, .955);

  if (colour) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}

const target = () => clamp(scrollY / (document.documentElement.scrollHeight - innerHeight));
let now = -1, last = 0, running = false;
function frame(t) {
  const dt = Math.min(.05, Math.max(0, t - last) / 1000); last = t;
  const goal = target();
  now = calm || now < 0 ? goal : now + (goal - now) * (1 - Math.exp(-dt * 7));
  if (Math.abs(goal - now) < .0001) now = goal;
  update(now);
  document.documentElement.dataset.p = now.toFixed(4);
  if (now !== goal) requestAnimationFrame(frame); else running = false;
}
const wake = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
addEventListener("scroll", wake, { passive: true });
addEventListener("resize", () => { resize(); wake(); });

await Promise.race([document.fonts.load("700 76px Archivo"), new Promise(r => setTimeout(r, 1500))]);
label("3 m", 0, -W / 2 - .42, 0);
label("3 m", -W / 2 - .42, 0, Math.PI / 2);
resize();
update(1); // prepare the colour scene up front, so it does not stutter mid-scroll
wake();
