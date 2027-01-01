import * as THREE from '../vendor/three.module.js';
import { TAU, M, mesh, limb, mergeColored, extrudeProfile, sidePanel, roundedRectShape, rng } from './utils.js';
import { std, phys, ell, cyl, roundedPanel, roundedBox, makeWheel, skull, skullGeometry, boneItem } from './mat.js';
import { numberTexture, plateTexture } from './textures.js';
import { buildDriver } from './characters.js';

const boneVC = () => std('#ffffff', { vertexColors: true, roughness: 0.62, metalness: 0.04 });

/** A band offset from segment AB, for window trim/glass. */
function bandShape(A, B, t0, t1, off, thick) {
  const dx = B[0] - A[0], dy = B[1] - A[1];
  const len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const P = (t, k) => [A[0] + dx * t + nx * (off + k), A[1] + dy * t + ny * (off + k)];
  const p0 = P(t0, 0), p1 = P(t1, 0), p2 = P(t1, -thick), p3 = P(t0, -thick);
  const s = new THREE.Shape();
  s.moveTo(p0[0], p0[1]); s.lineTo(p1[0], p1[1]); s.lineTo(p2[0], p2[1]); s.lineTo(p3[0], p3[1]); s.closePath();
  return s;
}

export const RED_PALETTE = { main: '#7f878b', accent: '#b92d26', trim: '#f3ead7', rim: '#c8ccd0' };

export function buildRedRud(opts = {}) {
  const pal = { ...RED_PALETTE, ...(opts.palette || {}) };
  const number = opts.number ?? 73;
  const decor = opts.decor !== false;
  const g = new THREE.Group();
  const round = [], stats = { wheels: [], frontWheels: [], rearWheels: [], brakeLights: [], exhaust: [] };

  const mainMat = phys(pal.main, { metalness: 0.55, roughness: 0.34, clearcoat: 0.72, clearcoatRoughness: 0.25 });
  const accentMat = phys(pal.accent, { metalness: 0.38, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const darkMat = std('#1b1e21', { roughness: 0.62, metalness: 0.25 });
  const bumperMat = std('#2a2d30', { roughness: 0.68, metalness: 0.2 });
  const glassMat = phys('#162731', { metalness: 0.45, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.93 });
  const chromeMat = std('#dfe3e6', { metalness: 0.92, roughness: 0.18 });
  const headMat = std('#fff4cc', { emissive: '#ffe7a3', emissiveIntensity: 0.85, roughness: 0.15 });
  const tailMat = std('#e2232c', { emissive: '#ff1622', emissiveIntensity: 0.75, roughness: 0.25 });
  const amberMat = std('#ff9a1f', { emissive: '#ff7b00', emissiveIntensity: 0.55, roughness: 0.25 });

  // ---- lower chassis ----
  g.add(mesh(new THREE.BoxGeometry(1.44, 0.2, 3.06), darkMat, 0, 0.35, 0));

  // ---- main body shell (side silhouette extruded across X) ----
  const s = new THREE.Shape();
  s.moveTo(-1.7, 0.43);
  s.lineTo(-1.79, 0.5);
  s.quadraticCurveTo(-1.84, 0.72, -1.74, 0.9);
  s.quadraticCurveTo(-1.58, 1.04, -1.38, 1.17);
  s.quadraticCurveTo(-1.28, 1.37, -1.0, 1.42);
  s.lineTo(0.2, 1.44);
  s.quadraticCurveTo(0.46, 1.44, 0.66, 1.19);
  s.lineTo(0.95, 0.98);
  s.quadraticCurveTo(1.4, 0.95, 1.65, 0.85);
  s.quadraticCurveTo(1.82, 0.8, 1.83, 0.63);
  s.quadraticCurveTo(1.84, 0.48, 1.68, 0.42);
  s.lineTo(-1.7, 0.43);
  const body = new THREE.Mesh(extrudeProfile(s, 1.58, 0.07, 14), mainMat);
  body.castShadow = true; body.receiveShadow = false; g.add(body);

  // ---- roof panel, spoiler, stripes ----
  const roof = roundedPanel(1.34, 1.2, 0.07, 0.18, 0.028, accentMat);
  roof.rotation.x = -Math.PI / 2; roof.position.set(0, 1.455, -0.36); g.add(roof);
  const spoiler = roundedBox(1.05, 0.055, 0.28, 0.06, accentMat);
  spoiler.position.set(0, 1.42, -1.3); spoiler.rotation.x = -0.2; g.add(spoiler);
  for (const sx of [-1, 1]) g.add(limb([sx * 0.46, 1.34, -1.24], [sx * 0.46, 1.415, -1.27], 0.03, 0.03, darkMat, 6));
  for (const sx of [-1, 1]) {
    const stripe = mesh(new THREE.BoxGeometry(0.17, 0.026, 0.78), accentMat, sx * 0.24, 0.952, 1.27, 0.17, 0, 0);
    g.add(stripe);
    // side stripe between wheels
    g.add(mesh(new THREE.BoxGeometry(0.018, 0.155, 1.36), accentMat, sx * 0.876, 0.63, 0));
    // rocker panel
    g.add(mesh(new THREE.BoxGeometry(0.035, 0.085, 1.42), bumperMat, sx * 0.868, 0.445, 0));
  }
  // antenna
  g.add(limb([-0.72, 1.43, -0.82], [-0.82, 2.15, -0.92], 0.012, 0.006, darkMat, 5));
  g.add(ell(0.03, 0.03, 0.03, accentMat, -0.82, 2.16, -0.92, 8));

  // ---- glass ----
  // windshield
  const wsA = [0.9, 0.985], wsB = [0.5, 1.43];
  const wsTrim = new THREE.Mesh(extrudeProfile(bandShape(wsA, wsB, 0.02, 0.97, 0.024, 0.03), 1.34, 0.012), darkMat);
  wsTrim.castShadow = false; g.add(wsTrim);
  const wsGlass = new THREE.Mesh(extrudeProfile(bandShape(wsA, wsB, 0.09, 0.9, 0.04, 0.012), 1.15, 0.008), glassMat);
  g.add(wsGlass);
  // rear hatch glass
  const rA = [-1.72, 0.91], rB = [-1.2, 1.39];
  const rTrim = new THREE.Mesh(extrudeProfile(bandShape(rA, rB, 0.08, 0.95, 0.03, 0.03), 1.3, 0.012), darkMat);
  g.add(rTrim);
  const rGlass = new THREE.Mesh(extrudeProfile(bandShape(rA, rB, 0.15, 0.86, 0.046, 0.012), 1.08, 0.008), glassMat);
  g.add(rGlass);
  // side windows
  const shp = (pts) => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath(); return sh; };
  const fTrim = shp([[0.3, 1.39], [0.859, 1.045], [0.27, 1.055]]);
  const fGlass = shp([[0.36, 1.355], [0.79, 1.09], [0.34, 1.095]]);
  const rwTrim = shp([[-0.95, 1.355], [-0.785, 0.93], [-0.22, 1.39], [-0.22, 1.065], [-1.03, 1.045]]);
  const rwTrim2 = shp([[-0.95, 1.36], [-0.19, 1.395], [-0.19, 1.06], [-1.02, 1.04]]);
  const rwGlass = shp([[-0.92, 1.33], [-0.245, 1.36], [-0.245, 1.11], [-0.975, 1.09]]);
  for (const side of [-1, 1]) {
    const rnd = 0.869;
    g.add(mesh(sidePanel(fTrim, rnd, side), darkMat, 0, 0, 0, 0, 0, 0, false));
    g.add(mesh(sidePanel(rwTrim2, rnd, side), darkMat, 0, 0, 0, 0, 0, 0, false));
    g.add(mesh(sidePanel(fGlass, rnd + 0.005, side), glassMat, 0, 0, 0, 0, 0, 0, false));
    g.add(mesh(sidePanel(rwGlass, rnd + 0.005, side), glassMat, 0, 0, 0, 0, 0, 0, false));
  }

  // ---- bumpers, bull bar, grille ----
  const fb = roundedPanel(1.66, 0.23, 0.16, 0.08, 0.035, bumperMat); fb.position.set(0, 0.51, 1.8); g.add(fb);
  const rb = roundedPanel(1.62, 0.22, 0.15, 0.08, 0.035, bumperMat); rb.position.set(0, 0.5, -1.8); g.add(rb);
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.5, 0.46, 1.91], [sx * 0.5, 1.0, 1.88], 0.036, 0.036, darkMat, 8));
    g.add(limb([sx * 0.5, 0.46, -1.87], [sx * 0.5, 0.93, -1.85], 0.032, 0.032, darkMat, 8));
  }
  for (const y of [0.66, 0.96]) g.add(limb([-0.8, y, 1.9], [0.8, y, 1.9], 0.036, 0.036, darkMat, 8));
  g.add(limb([-0.45, 0.45, -1.9], [0.45, 0.45, -1.9], 0.035, 0.035, darkMat, 8));
  // grille
  const grille = roundedPanel(0.68, 0.24, 0.06, 0.05, 0.015, bumperMat); grille.position.set(0, 0.77, 1.815); g.add(grille);
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.56, 0.022, 0.035), chromeMat, 0, 0.68 + i * 0.055, 1.85));
  g.add(ell(0.055, 0.055, 0.025, accentMat, 0, 0.77, 1.86, 12));

  // ---- lights ----
  for (const sx of [-1, 1]) {
    g.add(cyl(0.15, 0.16, 0.08, chromeMat, sx * 0.62, 0.77, 1.775, Math.PI / 2, 0, 0, 22));
    g.add(ell(0.132, 0.132, 0.045, headMat, sx * 0.62, 0.77, 1.82, 18));
    g.add(mesh(new THREE.TorusGeometry(0.148, 0.03, 8, 24), chromeMat, sx * 0.62, 0.77, 1.835, 0, 0, 0));
    g.add(ell(0.05, 0.05, 0.02, amberMat, sx * 0.79, 0.67, 1.78, 10));
    // tail lights
    const tl = roundedBox(0.25, 0.29, 0.055, 0.06, tailMat); tl.position.set(sx * 0.56, 0.8, -1.805); g.add(tl);
    const tlb = roundedBox(0.15, 0.08, 0.02, 0.03, headMat); tlb.position.set(sx * 0.56, 0.8, -1.836); g.add(tlb);
    stats.brakeLights.push(tailMat);
    // mirrors
    g.add(limb([sx * 0.8, 1.02, 0.42], [sx * 0.985, 1.08, 0.47], 0.025, 0.025, darkMat, 6));
    g.add(ell(0.115, 0.075, 0.07, accentMat, sx * 1.02, 1.1, 0.48, 14));
    g.add(ell(0.085, 0.055, 0.02, glassMat, sx * 1.035, 1.1, 0.435, 12));
    // handles
    const handle = roundedBox(0.03, 0.045, 0.17, 0.02, chromeMat); handle.position.set(sx * 0.874, 0.99, 0.02); g.add(handle);
    // mud flaps
    const flapR = roundedBox(0.28, 0.24, 0.035, 0.03, bumperMat); flapR.position.set(sx * 0.8, 0.26, -1.52); g.add(flapR);
    const flapF = roundedBox(0.28, 0.22, 0.035, 0.03, bumperMat); flapF.position.set(sx * 0.8, 0.26, 1.49); g.add(flapF);
  }
  // fuel cap
  g.add(cyl(0.07, 0.07, 0.025, chromeMat, 0.876, 0.82, -1.02, 0, 0, Math.PI / 2, 14));
  // plates
  const rearPlate = mesh(new THREE.PlaneGeometry(0.5, 0.165), std('#ffffff', { map: plateTexture(String(number), '#f1e8d0', '#1a1c1a'), roughness: 0.55 }), 0, 0.52, -1.885, 0, Math.PI, 0, false);
  g.add(rearPlate);
  const frontPlate = mesh(new THREE.PlaneGeometry(0.44, 0.145), std('#ffffff', { map: plateTexture('RED RUD', '#f1e8d0', '#1a1c1a'), roughness: 0.55 }), 0, 0.515, 1.91, 0, 0, 0, false);
  g.add(frontPlate);
  // exhaust
  g.add(cyl(0.048, 0.055, 0.34, chromeMat, -0.48, 0.345, -1.86, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.048, 0.055, 0.34, darkMat, -0.48, 0.345, -1.72, Math.PI / 2, 0, 0, 12));
  stats.exhaust.push(new THREE.Vector3(-0.48, 0.35, -1.95));

  // ---- fender flares ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.TorusGeometry(0.45, 0.06, 8, 18, Math.PI), darkMat, sx * 0.857, 0.36, sz * 1.13, 0, Math.PI / 2, 0));
  }

  // ---- wheels ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = makeWheel({ radius: 0.36, width: 0.26, rim: pal.rim, tire: '#131517', accent: pal.accent, spokes: 5, hubColor: pal.trim });
    w.position.set(sx * 0.835, 0.365, sz * 1.13);
    g.add(w); stats.wheels.push(w);
    (sz > 0 ? stats.frontWheels : stats.rearWheels).push(w);
  }

  // ---- number roundels ----
  const numMat = std('#ffffff', { map: numberTexture(number, pal.trim, pal.accent), roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const side of [-1, 1]) {
    const d = mesh(new THREE.CircleGeometry(0.235, 28), numMat, side * 0.879, 0.83, 0.23, 0, side * Math.PI / 2, 0, false);
    g.add(d);
  }

  // ---- skeleton decoration ----
  if (decor) {
    const items = [];
    const boneCol = '#e9dfc8';
    const surfY = (z) => 1.0 - Math.max(0, z - 0.92) * 0.165;
    // spine
    for (let z = 1.36; z > 1.01; z -= 0.05) boneItem(items, [0, surfY(z) + 0.045, z], [0, surfY(z - 0.05) + 0.045, z - 0.05], 0.023, boneCol);
    // ribs
    const ribRadii = [0.095, 0.12, 0.13, 0.125, 0.11, 0.09];
    const ribZ = [1.31, 1.25, 1.19, 1.13, 1.07, 1.02];
    const ribGeo = new THREE.TorusGeometry(1, 0.16, 6, 14, Math.PI);
    for (let i = 0; i < ribZ.length; i++) {
      const z = ribZ[i], r = ribRadii[i];
      items.push({ geo: ribGeo, color: boneCol, matrix: M(0, surfY(z) + 0.035, z, 0, 0, 0, r, r * 0.68, r) });
    }
    // sternum
    boneItem(items, [0, surfY(1.32) + 0.1, 1.32], [0, surfY(1.03) + 0.09, 1.03], 0.018, boneCol, false);
    // pelvis
    items.push({ geo: new THREE.SphereGeometry(1, 10, 7), color: boneCol, matrix: M(0, surfY(1.0) + 0.055, 0.99, 0, 0, 0, 0.13, 0.04, 0.075) });
    // arms
    for (const sx of [-1, 1]) {
      boneItem(items, [sx * 0.13, surfY(1.32) + 0.055, 1.31], [sx * 0.25, surfY(1.2) + 0.055, 1.2], 0.022, boneCol);
      boneItem(items, [sx * 0.25, surfY(1.2) + 0.055, 1.2], [sx * 0.32, surfY(1.08) + 0.055, 1.11], 0.02, boneCol);
      // legs (bent outwards, knees up on the hood)
      boneItem(items, [sx * 0.085, surfY(0.97) + 0.055, 0.97], [sx * 0.2, surfY(0.95) + 0.12, 0.88], 0.027, boneCol);
      boneItem(items, [sx * 0.2, surfY(0.95) + 0.12, 0.88], [sx * 0.24, surfY(0.95) + 0.055, 0.76], 0.023, boneCol);
    }
    const bonesMesh = new THREE.Mesh(mergeColored(items), boneVC());
    bonesMesh.castShadow = true; g.add(bonesMesh);
    // hood skull
    const hs = skull(boneVC(), 0.84, 0, surfY(1.45) + 0.165, 1.49);
    hs.rotation.x = -1.08; g.add(hs);
    // bumper skulls + crossbones
    const bItems = [];
    for (const cx of [-0.5, 0.0, 0.5]) {
      boneItem(bItems, [cx - 0.19, 0.6, 1.925], [cx + 0.19, 0.68, 1.925], 0.026, boneCol);
      boneItem(bItems, [cx - 0.19, 0.68, 1.92], [cx + 0.19, 0.6, 1.92], 0.026, boneCol);
    }
    const bx = new THREE.Mesh(mergeColored(bItems), boneVC()); bx.castShadow = true; g.add(bx);
    for (const cx of [-0.5, 0.0, 0.5]) {
      const sk = skull(boneVC(), 0.68, cx, 0.66, 1.985); sk.rotation.x = 0.08; g.add(sk);
    }
  }

  // ---- driver (optional, mostly for other visuals) ----
  if (opts.driver) {
    const d = buildDriver(opts.driver); d.scale.setScalar(1.0); d.position.set(-0.3, 0.16, -0.15); g.add(d);
  }

  g.userData = stats;
  return g;
}
