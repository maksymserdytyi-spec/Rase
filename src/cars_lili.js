import * as THREE from '../vendor/three.module.js';
import { TAU, M, mesh, limb, mergeColored, extrudeProfile, sidePanel, roundedRectShape, rng, clamp } from './utils.js';
import { std, phys, ell, cyl, roundedPanel, roundedBox, makeWheel, buildViolets } from './mat.js';
import { numberTexture, plateTexture, textSign } from './textures.js';
import { buildDriver } from './characters.js';

export const LILI_PALETTE = { paint: '#6a2ed6', dark: '#3e188f', accent: '#f7e8cc', seat: '#f5ead6', seatTrim: '#6a2ed6', rim: '#f0e8d8', numberBg: '#f7e8cc', numberFg: '#5520b0' };

function liliVioletPlacements(seed = 11) {
  const rand = rng(seed);
  const ps = [];
  const add = (x, y, z, s = 1, rx = 0, ry = rand() * TAU, rz = 0) => ps.push({ x, y, z, s, rx, ry, rz });
  const hoodY = (z) => 0.995 - Math.max(0, z - 0.78) * 0.115 - Math.max(0, z - 1.3) * 0.24;
  const rearY = (z) => 0.995 + (z + 1.02) * 0.14;
  // hood edge garlands
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5, z = 0.86 + t * 0.66;
      add(sx * (0.54 - 0.055 * t) + (rand() - 0.5) * 0.03, hoodY(z) + 0.04, z + (rand() - 0.5) * 0.04, 0.82 + rand() * 0.22, (rand() - 0.5) * 0.25, rand() * TAU, (rand() - 0.5) * 0.3);
    }
  }
  // hood clusters
  add(-0.26, hoodY(1.5) + 0.045, 1.5, 0.95, 0.15, 0.8, 0.1);
  add(-0.13, hoodY(1.57) + 0.045, 1.57, 0.8, 0, 2.1, 0);
  add(0.27, hoodY(1.41) + 0.045, 1.41, 0.86, 0, 0.5, 0.2);
  add(0.38, hoodY(1.55) + 0.04, 1.55, 0.7, 0, 1.2, -0.1);
  // by headlights
  for (const sx of [-1, 1]) add(sx * 0.67, 0.84, 1.57, 0.86, 0.1, rand() * TAU, sx * 0.3);
  // windshield base row
  for (let i = 0; i < 5; i++) add(-0.42 + i * 0.21, 1.0 + Math.sin((i / 4) * Math.PI) * 0.012, 0.705 - Math.abs(i - 2) * 0.02, 0.72 + rand() * 0.2, -0.05, rand() * TAU, (rand() - 0.5) * 0.3);
  // door tops (facing sideways)
  for (const sx of [-1, 1]) {
    add(sx * 0.878, 0.86, 0.13, 0.78, 0, 0, sx * 1.25);
    add(sx * 0.878, 0.815, -0.1, 0.66, 0, 0, sx * 1.25);
    add(sx * 0.878, 0.79, 0.32, 0.58, 0, 0, sx * 1.25);
  }
  // rear deck garlands
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = -1.08 - i * 0.15;
      add(sx * (0.52 - 0.022 * i), rearY(z) + 0.045, z, 0.8 + rand() * 0.24, (rand() - 0.5) * 0.3, rand() * TAU, (rand() - 0.5) * 0.3);
    }
  }
  // rear central bouquet
  add(-0.14, rearY(-1.6) + 0.05, -1.6, 0.98, 0.1, 0.4, 0);
  add(0.05, rearY(-1.66) + 0.05, -1.66, 0.82, 0, 1.5, 0.2);
  add(0.24, rearY(-1.57) + 0.05, -1.57, 0.78, 0, 2.6, 0);
  // around headrest fairings
  for (const sx of [-1, 1]) {
    add(sx * 0.55, 1.07, -0.66, 0.82, 0.2, rand() * TAU, sx * 0.5);
    add(sx * 0.6, 1.0, -0.92, 0.74, 0, rand() * TAU, sx * 0.4);
  }
  return ps;
}

export function buildLiLi(opts = {}) {
  const pal = { ...LILI_PALETTE, ...(opts.palette || {}) };
  const decor = opts.decor !== false;
  const number = opts.number ?? null;
  const g = new THREE.Group();
  const stats = { wheels: [], frontWheels: [], rearWheels: [], brakeLights: [], exhaust: [] };

  const paint = phys(pal.paint, { metalness: 0.58, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
  const paintDark = phys(pal.dark, { metalness: 0.5, roughness: 0.3, clearcoat: 0.8 });
  const cream = phys(pal.accent, { metalness: 0.18, roughness: 0.3, clearcoat: 0.75 });
  const chrome = std('#e6e8ec', { metalness: 0.95, roughness: 0.14 });
  const chromeDark = std('#9ea4ab', { metalness: 0.9, roughness: 0.25 });
  const glass = phys('#bfe0ea', { metalness: 0.05, roughness: 0.03, transparent: true, opacity: 0.28, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const seatMat = std(pal.seat, { roughness: 0.55 });
  const seatTrim = std(pal.seatTrim, { roughness: 0.5, metalness: 0.15 });
  const darkLeather = std('#2a1d37', { roughness: 0.72 });
  const wood = std('#5a3b27', { roughness: 0.45 });
  const headMat = std('#fff2c9', { emissive: '#ffe4a0', emissiveIntensity: 0.85, roughness: 0.15 });
  const tailMat = std('#e2263a', { emissive: '#ff1c2d', emissiveIntensity: 0.8, roughness: 0.25 });
  const amberMat = std('#ff9e27', { emissive: '#ff7a00', emissiveIntensity: 0.5, roughness: 0.25 });
  stats.brakeLights.push(tailMat);

  // ---- chassis ----
  g.add(mesh(new THREE.BoxGeometry(1.5, 0.2, 3.1), std('#1c1922', { roughness: 0.7 }), 0, 0.34, 0));

  // ---- curvy body shell ----
  const s = new THREE.Shape();
  s.moveTo(-1.68, 0.43);
  s.bezierCurveTo(-1.83, 0.48, -1.86, 0.72, -1.72, 0.86);
  s.bezierCurveTo(-1.56, 0.98, -1.24, 0.995, -1.02, 0.965);
  s.bezierCurveTo(-0.84, 0.94, -0.72, 0.85, -0.5, 0.84);
  s.lineTo(0.42, 0.84);
  s.bezierCurveTo(0.58, 0.85, 0.72, 0.9, 0.75, 0.975);
  s.bezierCurveTo(0.96, 0.965, 1.32, 0.91, 1.57, 0.82);
  s.bezierCurveTo(1.76, 0.765, 1.86, 0.64, 1.8, 0.52);
  s.bezierCurveTo(1.77, 0.45, 1.68, 0.43, 1.55, 0.43);
  s.lineTo(-1.68, 0.43);
  const body = new THREE.Mesh(extrudeProfile(s, 1.55, 0.1, 16), paint);
  body.castShadow = true; g.add(body);

  // ---- cream side swoosh + chrome spear ----
  const sw = new THREE.Shape();
  sw.moveTo(-1.57, 0.61); sw.quadraticCurveTo(-1.1, 0.55, -0.55, 0.6); sw.quadraticCurveTo(0.1, 0.66, 0.65, 0.7);
  sw.quadraticCurveTo(1.1, 0.69, 1.5, 0.62); sw.lineTo(1.5, 0.675); sw.quadraticCurveTo(1.1, 0.745, 0.65, 0.755);
  sw.quadraticCurveTo(0.1, 0.715, -0.55, 0.655); sw.quadraticCurveTo(-1.1, 0.605, -1.57, 0.665); sw.closePath();
  for (const side of [-1, 1]) {
    g.add(mesh(sidePanel(sw, 0.878, side, 14), cream, 0, 0, 0, 0, 0, 0, false));
    g.add(cyl(0.023, 0.023, 2.55, chrome, side * 0.886, 0.55, -0.05, Math.PI / 2, 0, 0, 10));
  }

  // ---- speedster fairings behind seats ----
  for (const sx of [-1, 1]) {
    const fair = ell(0.25, 0.175, 0.44, paint, sx * 0.37, 0.985, -0.73, 26); fair.rotation.x = -0.1; g.add(fair);
    g.add(ell(0.035, 0.035, 0.36, chrome, sx * 0.37, 1.155, -0.76, 12));
  }

  // ---- fender arches ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.TorusGeometry(0.435, 0.055, 8, 20, Math.PI), paintDark, sx * 0.868, 0.345, sz * 1.13, 0, Math.PI / 2, 0));
    g.add(mesh(new THREE.TorusGeometry(0.475, 0.018, 6, 20, Math.PI * 0.82), chrome, sx * 0.876, 0.36, sz * 1.13, 0, Math.PI / 2, Math.PI * 0.09));
  }

  // ---- bumpers, grille, lights ----
  const fb = roundedPanel(1.7, 0.15, 0.13, 0.07, 0.03, chrome); fb.position.set(0, 0.5, 1.84); g.add(fb);
  const rb = roundedPanel(1.64, 0.14, 0.12, 0.07, 0.03, chrome); rb.position.set(0, 0.49, -1.83); g.add(rb);
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.48, 0.43, 1.9], [sx * 0.48, 0.68, 1.91], 0.04, 0.036, chrome, 10));
    g.add(ell(0.065, 0.065, 0.035, chrome, sx * 0.48, 0.7, 1.925, 12));
    g.add(limb([sx * 0.45, 0.43, -1.88], [sx * 0.45, 0.63, -1.89], 0.035, 0.032, chrome, 10));
  }
  const grFrame = roundedPanel(0.7, 0.235, 0.05, 0.08, 0.02, chrome); grFrame.position.set(0, 0.68, 1.812); g.add(grFrame);
  const grIn = roundedPanel(0.6, 0.165, 0.04, 0.06, 0.015, std('#1a1620', { roughness: 0.6 })); grIn.position.set(0, 0.68, 1.835); g.add(grIn);
  for (let i = -3; i <= 3; i++) g.add(mesh(new THREE.BoxGeometry(0.018, 0.17, 0.028), chrome, i * 0.075, 0.68, 1.862));
  for (const sx of [-1, 1]) {
    // headlights
    g.add(mesh(new THREE.TorusGeometry(0.14, 0.032, 9, 24), chrome, sx * 0.6, 0.74, 1.79));
    g.add(ell(0.118, 0.118, 0.055, headMat, sx * 0.6, 0.74, 1.795, 18));
    g.add(ell(0.045, 0.045, 0.02, std('#ffffff', { emissive: '#fffbe8', emissiveIntensity: 0.8 }), sx * 0.57, 0.78, 1.842, 10));
    g.add(ell(0.055, 0.048, 0.03, amberMat, sx * 0.78, 0.63, 1.73, 10));
    // fins
    const fin = ell(0.055, 0.1, 0.42, paint, sx * 0.66, 1.03, -1.4, 18); fin.rotation.x = 0.16; g.add(fin);
    const finChrome = ell(0.03, 0.03, 0.3, chrome, sx * 0.66, 1.11, -1.44, 10); finChrome.rotation.x = 0.16; g.add(finChrome);
    // tail lights
    g.add(mesh(new THREE.TorusGeometry(0.105, 0.026, 8, 22), chrome, sx * 0.5, 0.77, -1.79));
    g.add(ell(0.085, 0.085, 0.045, tailMat, sx * 0.5, 0.77, -1.8, 16));
    // mirrors
    g.add(limb([sx * 0.74, 1.0, 0.58], [sx * 0.88, 1.06, 0.57], 0.022, 0.022, chrome, 6));
    g.add(ell(0.09, 0.06, 0.055, paint, sx * 0.92, 1.085, 0.56, 14));
    g.add(ell(0.065, 0.04, 0.018, std('#c7dbe2', { metalness: 0.6, roughness: 0.08 }), sx * 0.928, 1.085, 0.522, 10));
    // door handles
    g.add(ell(0.035, 0.03, 0.12, chrome, sx * 0.888, 0.86, -0.12, 10));
  }
  // rear plate + exhausts
  g.add(mesh(new THREE.PlaneGeometry(0.52, 0.17), std('#ffffff', { map: plateTexture('LI-LI', '#f7ead6', '#4d1fa0'), roughness: 0.5 }), 0, 0.61, -1.895, 0.08, Math.PI, 0, false));
  const fp = mesh(new THREE.PlaneGeometry(0.42, 0.14), std('#ffffff', { map: plateTexture('LI-LI', '#f7ead6', '#4d1fa0'), roughness: 0.5 }), 0, 0.43, 1.91, 0, 0, 0, false); g.add(fp);
  for (const sx of [-1, 1]) {
    g.add(cyl(0.045, 0.052, 0.34, chrome, sx * 0.34, 0.345, -1.86, Math.PI / 2, 0, 0, 14));
    g.add(cyl(0.04, 0.045, 0.34, chromeDark, sx * 0.34, 0.345, -1.72, Math.PI / 2, 0, 0, 12));
    stats.exhaust.push(new THREE.Vector3(sx * 0.34, 0.35, -1.95));
  }
  // hood ornament
  const hoodOrn = ell(0.045, 0.05, 0.14, chrome, 0, 0.875, 1.56, 12); hoodOrn.rotation.x = 0.25; g.add(hoodOrn);

  // ---- windshield ----
  const wsGroup = new THREE.Group();
  const glassShape = new THREE.Shape();
  glassShape.moveTo(0.745, 0.995); glassShape.lineTo(0.485, 1.425); glassShape.lineTo(0.455, 1.425); glassShape.lineTo(0.705, 0.985); glassShape.closePath();
  const ws = new THREE.Mesh(extrudeProfile(glassShape, 1.22, 0.008, 4), glass);
  ws.renderOrder = 3; wsGroup.add(ws);
  // chrome frame
  wsGroup.add(cyl(0.028, 0.028, 1.32, chrome, 0, 1.43, 0.47, 0, 0, Math.PI / 2, 12));
  wsGroup.add(cyl(0.023, 0.023, 1.3, chrome, 0, 0.99, 0.728, 0, 0, Math.PI / 2, 12));
  for (const sx of [-1, 1]) {
    wsGroup.add(limb([sx * 0.64, 0.99, 0.735], [sx * 0.64, 1.435, 0.468], 0.027, 0.026, chrome, 10));
    wsGroup.add(ell(0.035, 0.035, 0.035, chrome, sx * 0.64, 1.442, 0.466, 10));
  }
  // wipers
  wsGroup.add(limb([-0.3, 1.01, 0.718], [0.2, 1.16, 0.63], 0.012, 0.01, chromeDark, 5));
  wsGroup.add(limb([0.12, 0.995, 0.724], [0.46, 1.12, 0.652], 0.012, 0.01, chromeDark, 5));
  g.add(wsGroup);

  // ---- interior ----
  g.add(mesh(new THREE.BoxGeometry(1.16, 0.04, 1.08), darkLeather, 0, 0.862, -0.05));
  for (const sx of [-1, 1]) {
    // seat cushion + backrest + headrest
    g.add(ell(0.255, 0.085, 0.275, seatMat, sx * 0.36, 0.925, -0.2, 20));
    const back = roundedPanel(0.47, 0.54, 0.14, 0.15, 0.055, seatMat); back.position.set(sx * 0.36, 1.16, -0.47); back.rotation.x = -0.16; g.add(back);
    const piping = roundedPanel(0.36, 0.42, 0.03, 0.12, 0.02, seatTrim); piping.position.set(sx * 0.36, 1.17, -0.395); piping.rotation.x = -0.16; g.add(piping);
    const piping2 = roundedPanel(0.3, 0.36, 0.03, 0.1, 0.02, seatMat); piping2.position.set(sx * 0.36, 1.17, -0.38); piping2.rotation.x = -0.16; g.add(piping2);
    g.add(ell(0.19, 0.12, 0.11, seatMat, sx * 0.36, 1.44, -0.55, 16));
    // side bolster on tunnel side
    g.add(ell(0.065, 0.2, 0.22, seatMat, sx * 0.12, 1.03, -0.25, 14));
    // door card
    g.add(ell(0.07, 0.16, 0.36, seatMat, sx * 0.74, 0.955, -0.05, 14));
  }
  // centre tunnel, shifter, dashboard
  const tunnel = roundedBox(0.2, 0.14, 0.86, 0.055, darkLeather); tunnel.position.set(0, 0.96, -0.08); g.add(tunnel);
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.012, 0.72), chrome, 0, 1.035, -0.08));
  g.add(cyl(0.017, 0.022, 0.17, chrome, 0, 1.09, 0.11, 0, 0, 0, 10));
  g.add(ell(0.052, 0.052, 0.052, cream, 0, 1.185, 0.11, 14));
  const dash = ell(0.56, 0.13, 0.16, darkLeather, 0, 1.015, 0.45, 22); g.add(dash);
  g.add(ell(0.5, 0.035, 0.05, cream, 0, 1.075, 0.465, 18));
  g.add(ell(0.5, 0.02, 0.045, chrome, 0, 1.055, 0.49, 18));
  // steering wheel
  const swheel = new THREE.Group();
  swheel.add(mesh(new THREE.TorusGeometry(0.17, 0.026, 10, 28), wood));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.52;
    const sp = mesh(new THREE.BoxGeometry(0.03, 0.17, 0.025), chrome, Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0, 0, 0, a - Math.PI / 2);
    swheel.add(sp);
  }
  swheel.add(ell(0.055, 0.055, 0.04, cream, 0, 0, 0.01, 14));
  swheel.position.set(-0.36, 1.11, 0.2); swheel.rotation.x = -0.38; g.add(swheel);
  g.add(limb([-0.36, 1.04, 0.47], [-0.36, 1.09, 0.22], 0.04, 0.035, darkLeather, 10));
  // pedals
  for (const px of [-0.48, -0.34]) g.add(mesh(new THREE.BoxGeometry(0.09, 0.02, 0.14), chromeDark, px, 0.87, 0.36, -0.5, 0, 0));

  // ---- wheels ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = makeWheel({ radius: 0.34, width: 0.25, rim: pal.rim, tire: '#151318', accent: pal.paint, whitewall: true, spokes: 8, hubColor: '#fbf4e6' });
    w.position.set(sx * 0.845, 0.345, sz * 1.13);
    g.add(w); stats.wheels.push(w);
    (sz > 0 ? stats.frontWheels : stats.rearWheels).push(w);
  }

  // ---- roundel for bot variants ----
  if (number != null) {
    const numMat = std('#ffffff', { map: numberTexture(number, pal.numberBg, pal.numberFg), roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const side of [-1, 1]) g.add(mesh(new THREE.CircleGeometry(0.23, 28), numMat, side * 0.884, 0.81, 0.1, 0, side * Math.PI / 2, 0, false));
  }

  // ---- violets ----
  if (decor) {
    const violets = buildViolets(liliVioletPlacements(11), 21);
    g.add(violets);
  }

  // ---- driver ----
  if (opts.driver) {
    const d = buildDriver(opts.driver);
    d.scale.setScalar(opts.driver === 'ron' ? 1.03 : 0.97);
    d.position.set(-0.36, 0.07, -0.1);
    g.add(d);
  }

  g.userData = stats;
  return g;
}
