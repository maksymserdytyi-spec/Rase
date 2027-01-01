import * as THREE from '../vendor/three.module.js';
import { TAU, M, mergeColored, roundedRectShape, rng, clamp } from './utils.js';

export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02, ...o });
export const phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.2, ...o });

export function ell(rx, ry, rz, mat, x = 0, y = 0, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.max(10, Math.round(seg * 0.65))), mat);
  m.scale.set(rx, ry, rz); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = false;
  return m;
}
export function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 18, open = false) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = false;
  return m;
}
export function roundedPanel(w, h, depth, r, bevel, mat) {
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 5, steps: 1 });
  g.translate(0, 0, -depth / 2);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = false; return m;
}
export function roundedBox(w, h, d, r, mat) {
  const m = roundedPanel(w, h, d, r, Math.min(0.03, d * 0.2), mat);
  m.castShadow = true; return m;
}

/** Chain of tapered limbs with sphere joints. points: [[x,y,z]...], mats per segment (last used for end cap). */
export function chain(points, radii, mats, seg = 10) {
  const g = new THREE.Group();
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(...points[i]), b = new THREE.Vector3(...points[i + 1]);
    const dir = b.clone().sub(a), len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radii[i + 1], radii[i], len, seg, 1), mats[i]);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true; g.add(m);
    g.add(ell(radii[i + 1], radii[i + 1], radii[i + 1], mats[Math.min(i + 1, mats.length - 1)], ...points[i + 1], 12));
    if (i === 0) g.add(ell(radii[0], radii[0], radii[0], mats[0], ...points[0], 12));
  }
  return g;
}

/** Single rounded bone between two points, added to merge list. */
export function boneItem(list, a, b, r = 0.024, color = '#e9dfc7', joint = true) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A), len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = A.clone().addScaledVector(dir, 0.5);
  const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1);
  list.push({ geo: g, color, matrix: mat });
  if (joint) {
    const s = new THREE.SphereGeometry(r * 1.55, 7, 5);
    list.push({ geo: s, color, matrix: M(A.x, A.y, A.z) });
    list.push({ geo: s, color, matrix: M(B.x, B.y, B.z) });
  }
}

let _skullGeo = null;
/** Merged low-poly skull geometry, facing +Z, about 0.34 wide. Vertex-coloured. */
export function skullGeometry() {
  if (_skullGeo) return _skullGeo;
  const bone = '#ece2c8', dark = '#171410', tooth = '#f6eedb';
  const items = [];
  const sphere = new THREE.SphereGeometry(1, 12, 9);
  const box = new THREE.BoxGeometry(1, 1, 1);
  // cranium
  items.push({ geo: sphere, color: bone, matrix: M(0, 0.055, -0.01, 0, 0, 0, 0.155, 0.155, 0.15) });
  // cheek / brow
  items.push({ geo: sphere, color: bone, matrix: M(0, -0.025, 0.075, 0, 0, 0, 0.125, 0.08, 0.09) });
  // upper jaw
  items.push({ geo: box, color: bone, matrix: M(0, -0.105, 0.095, 0, 0, 0, 0.14, 0.06, 0.115) });
  // lower jaw (slightly narrower)
  items.push({ geo: box, color: bone, matrix: M(0, -0.155, 0.08, 0.12, 0, 0, 0.115, 0.055, 0.1) });
  // eye sockets
  items.push({ geo: sphere, color: dark, matrix: M(-0.062, 0.025, 0.126, 0, 0, 0, 0.045, 0.052, 0.035) });
  items.push({ geo: sphere, color: dark, matrix: M(0.062, 0.025, 0.126, 0, 0, 0, 0.045, 0.052, 0.035) });
  // nose
  items.push({ geo: sphere, color: dark, matrix: M(0, -0.045, 0.153, 0, 0, 0, 0.022, 0.032, 0.02) });
  // teeth gaps + teeth
  for (let i = -2; i <= 2; i++) {
    items.push({ geo: box, color: tooth, matrix: M(i * 0.028, -0.105, 0.153, 0, 0, 0, 0.022, 0.046, 0.02) });
  }
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    items.push({ geo: box, color: tooth, matrix: M(i * 0.025, -0.155, 0.133, 0.12, 0, 0, 0.02, 0.038, 0.018) });
  }
  // dark mouth line
  items.push({ geo: box, color: dark, matrix: M(0, -0.132, 0.142, 0, 0, 0, 0.115, 0.014, 0.03) });
  _skullGeo = mergeColored(items);
  return _skullGeo;
}

/** A skull mesh using the shared vertex-colour bone material. */
export function skull(matBone, scale = 1, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(skullGeometry(), matBone);
  m.scale.setScalar(scale); m.position.set(x, y, z); m.castShadow = true;
  return m;
}

/** Car wheels. Axis X. Group rotation: y = steering, x = rolling (order YXZ). */
export function makeWheel({ radius = 0.36, width = 0.26, rim = '#c9ccd0', tire = '#15171a', accent = '#b32a24', whitewall = false, spokes = 5, hubColor = '#d7d9dd' }) {
  const g = new THREE.Group();
  const tireMat = std(tire, { roughness: 0.92, metalness: 0.0 });
  const rimMat = std(rim, { roughness: 0.28, metalness: 0.82 });
  const accentMat = std(accent, { roughness: 0.4, metalness: 0.5 });
  const tube = radius * 0.225;
  const torus = new THREE.Mesh(new THREE.TorusGeometry(radius - tube, tube, 9, 26), tireMat);
  torus.rotation.y = Math.PI / 2; torus.castShadow = true; g.add(torus);
  // tread shoulder rings
  for (const sx of [-1, 1]) {
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(radius - tube - 0.005, tube * 0.72, 7, 24), tireMat);
    sidewall.rotation.y = Math.PI / 2; sidewall.position.x = sx * width * 0.34; sidewall.scale.set(1, 1, 1); sidewall.castShadow = true; g.add(sidewall);
    if (whitewall) {
      const ww = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.68, radius * 0.055, 6, 24), std('#f1ead8', { roughness: 0.8 }));
      ww.rotation.y = Math.PI / 2; ww.position.x = sx * (width * 0.44 + 0.004); g.add(ww);
    }
  }
  // rim barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 0.9, 22), rimMat);
  barrel.rotation.z = Math.PI / 2; barrel.castShadow = true; g.add(barrel);
  // outer lip
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.60, radius * 0.035, 6, 24), rimMat);
    lip.rotation.y = Math.PI / 2; lip.position.x = sx * width * 0.46; g.add(lip);
  }
  // spokes on both faces
  const spokeGeo = new THREE.BoxGeometry(width * 0.96, radius * 0.11, radius * 1.12);
  for (let i = 0; i < spokes; i++) {
    const sp = new THREE.Mesh(spokeGeo, rimMat);
    sp.rotation.x = (i / spokes) * Math.PI; // double spokes
    g.add(sp);
  }
  // hub caps
  for (const sx of [-1, 1]) {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.23, radius * 0.23, width * 0.12, 16), accentMat);
    hub.rotation.z = Math.PI / 2; hub.position.x = sx * width * 0.5; hub.castShadow = true; g.add(hub);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.115, 14, 8), std(hubColor, { metalness: 0.7, roughness: 0.3 }));
    cap.position.x = sx * width * 0.57; g.add(cap);
  }
  g.rotation.order = 'YXZ';
  return g;
}

/**
 * Build a merged bouquet of violets + leaves. placements: [{x,y,z,s,ry,rx,rz}]
 * Returns Group with petals (vertex-coloured) and gold centres.
 */
export function buildViolets(placements, seed = 5) {
  const group = new THREE.Group();
  const rand = rng(seed);
  const petalItems = [], centerItems = [], leafItems = [];
  const sphere = new THREE.SphereGeometry(1, 7, 5);
  const petalCols = ['#5d22c9', '#7434df', '#8c4ff0', '#4a1aa8', '#a36cf7', '#6a2ad6'];
  for (const p of placements) {
    const s = p.s || 1;
    const base = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, p.y, p.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ')),
      new THREE.Vector3(s, s, s)
    );
    const n = 5 + (rand() > 0.65 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rand() * 0.25;
      // petal pointing outward along local +Z, slightly cupped up
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.sin(a) * 0.065, 0.02 + rand() * 0.01, Math.cos(a) * 0.065),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.28, a, 0, 'YXZ')),
        new THREE.Vector3(0.048, 0.018, 0.085)
      );
      petalItems.push({ geo: sphere, color: petalCols[(rand() * petalCols.length) | 0], matrix: new THREE.Matrix4().multiplyMatrices(base, local) });
    }
    // small inner petals
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.4;
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.sin(a) * 0.024, 0.038, Math.cos(a) * 0.024),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, a, 0)),
        new THREE.Vector3(0.028, 0.018, 0.04)
      );
      petalItems.push({ geo: sphere, color: '#b78bfa', matrix: new THREE.Matrix4().multiplyMatrices(base, local) });
    }
    centerItems.push({ geo: sphere, color: '#ffd45a', matrix: new THREE.Matrix4().multiplyMatrices(base, M(0, 0.05, 0, 0, 0, 0, 0.036, 0.024, 0.036)) });
    // leaves
    for (let k = 0; k < 2; k++) {
      const a = rand() * TAU;
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.sin(a) * 0.12, 0.01, Math.cos(a) * 0.12),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, a + Math.PI / 2, 0)),
        new THREE.Vector3(0.055, 0.014, 0.095)
      );
      leafItems.push({ geo: sphere, color: k ? '#2c7a3f' : '#3a924c', matrix: new THREE.Matrix4().multiplyMatrices(base, local) });
    }
  }
  const petalMat = std('#ffffff', { vertexColors: true, roughness: 0.52, metalness: 0.02 });
  const leafMat = std('#ffffff', { vertexColors: true, roughness: 0.78 });
  group.add(new THREE.Mesh(mergeColored([...leafItems, ...petalItems, ...centerItems]), petalMat));
  group.children[0].castShadow = true;
  // slight emissive-like richness: second center mesh is merged already; keep 1 draw call
  return group;
}

/** Small fish (for Ron). Head towards +Y, total height ~0.95. */
export function buildBigFish(mapMat, finMat) {
  const g = new THREE.Group();
  const pts = [];
  const prof = [[0.0, 0.035], [0.08, 0.06], [0.22, 0.12], [0.40, 0.165], [0.58, 0.17], [0.74, 0.135], [0.86, 0.08], [0.93, 0.035], [0.96, 0.004]];
  for (const [y, r] of prof) pts.push(new THREE.Vector2(r, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 22), mapMat);
  body.scale.set(1, 1, 0.72); body.castShadow = true; g.add(body);
  // tail lobes at bottom
  const tailLobe = new THREE.SphereGeometry(1, 12, 8);
  const tl = new THREE.Mesh(tailLobe, finMat); tl.scale.set(0.105, 0.13, 0.035); tl.position.set(-0.085, 0.02, 0); tl.rotation.z = 0.55; tl.castShadow = true; g.add(tl);
  const tr = new THREE.Mesh(tailLobe, finMat); tr.scale.set(0.105, 0.13, 0.035); tr.position.set(0.085, 0.02, 0); tr.rotation.z = -0.55; tr.castShadow = true; g.add(tr);
  // dorsal fin
  const df = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 8), finMat); df.position.set(0, 0.58, -0.16); df.rotation.x = -1.15; df.scale.set(0.45, 1, 1); df.castShadow = true; g.add(df);
  // pectoral fins
  const p1 = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), finMat); p1.scale.set(0.02, 0.1, 0.075); p1.position.set(0.165, 0.45, 0.02); p1.rotation.x = 0.5; g.add(p1);
  const p2 = p1.clone(); p2.position.x = -0.165; g.add(p2);
  // eyes
  const white = std('#f8f4e8', { roughness: 0.3 });
  const black = std('#111111', { roughness: 0.2 });
  for (const sx of [-1, 1]) {
    g.add(ell(0.025, 0.036, 0.036, white, sx * 0.132, 0.8, 0.02, 12));
    g.add(ell(0.02, 0.024, 0.024, black, sx * 0.148, 0.802, 0.026, 10));
    g.add(ell(0.007, 0.007, 0.007, white, sx * 0.16, 0.815, 0.04, 6));
  }
  // mouth
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.014, 6, 12, Math.PI), std('#16333d', { roughness: 0.5 }));
  mouth.position.set(0, 0.895, 0.055); mouth.rotation.z = Math.PI; mouth.rotation.x = -0.2; g.add(mouth);
  return g;
}
