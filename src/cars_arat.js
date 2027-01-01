import * as THREE from '../vendor/three.module.js';
import { TAU, mesh, limb, extrudeProfile, sidePanel } from './utils.js';
import { std, phys, ell, cyl, roundedPanel, roundedBox, makeWheel } from './mat.js';
import { plateTexture } from './textures.js';
import { buildDriver } from './characters.js';

export const ARAT_PALETTE = {
  paint: '#12151b', stripe: '#ece6d6', pin: '#c9a35a', trim: '#1a1d22',
  steel: '#34393f', rim: '#2c3138', tire: '#121417', seat: '#7a5536', seatTrim: '#c9a35a',
};

/** A band offset from segment AB, for window trim / glass. */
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

/**
 * Arat — a black off-road jeep with ivory racing stripes, a tall boxy cabin,
 * a roof rack with a LED light bar, a bull bar and GTA-style LED headlights.
 */
export function buildArat(opts = {}) {
  const pal = { ...ARAT_PALETTE, ...(opts.palette || {}) };
  const decor = opts.decor !== false;
  const g = new THREE.Group();
  const stats = { wheels: [], frontWheels: [], rearWheels: [], brakeLights: [], exhaust: [] };
  const place = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };

  const paint = phys(pal.paint, { metalness: 0.72, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08 });
  const stripe = std(pal.stripe, { metalness: 0.2, roughness: 0.34, emissive: '#3b372c', emissiveIntensity: 0.32 });
  const pin = std(pal.pin, { metalness: 0.8, roughness: 0.28 });
  const dark = std(pal.trim, { roughness: 0.7, metalness: 0.22 });
  const rubber = std('#0c0d0f', { roughness: 0.92 });
  const steel = std(pal.steel, { roughness: 0.5, metalness: 0.62 });
  const chrome = std('#d7dce0', { metalness: 0.94, roughness: 0.16 });
  const glass = phys('#0d1b25', { metalness: 0.35, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
  const seatMat = std(pal.seat, { roughness: 0.58, metalness: 0.05 });
  const seatTrim = std(pal.seatTrim, { roughness: 0.45, metalness: 0.25 });
  const headMat = std('#eaf6ff', { emissive: '#cfeaff', emissiveIntensity: 2.3, roughness: 0.12, metalness: 0.1 });
  const ledMat = std('#f4fbff', { emissive: '#e2f4ff', emissiveIntensity: 2.6, roughness: 0.15 });
  const tailMat = std('#d11225', { emissive: '#ff1b2d', emissiveIntensity: 1.5, roughness: 0.22 });
  const amberMat = std('#ff9d21', { emissive: '#ff8200', emissiveIntensity: 1.4, roughness: 0.25 });
  stats.brakeLights.push(tailMat);

  // ---- ladder chassis + axles ----
  g.add(mesh(new THREE.BoxGeometry(1.46, 0.22, 3.92), dark, 0, 0.48, 0));
  for (const sz of [-1.27, 1.27]) g.add(cyl(0.075, 0.075, 1.86, steel, 0, 0.45, sz, 0, 0, Math.PI / 2, 12));

  // ---- main body tub / hood shell ----
  const s = new THREE.Shape();
  s.moveTo(-1.98, 0.52);
  s.quadraticCurveTo(-2.07, 0.58, -2.05, 0.76);
  s.lineTo(-2.04, 1.12);
  s.quadraticCurveTo(-2.03, 1.23, -1.9, 1.25);
  s.lineTo(0.86, 1.25);                                   // beltline + cowl
  s.quadraticCurveTo(1.46, 1.22, 1.93, 1.12);             // long flat hood
  s.quadraticCurveTo(2.07, 1.09, 2.07, 0.93);
  s.lineTo(2.05, 0.66);
  s.quadraticCurveTo(2.03, 0.52, 1.88, 0.52);
  s.closePath();
  const body = new THREE.Mesh(extrudeProfile(s, 1.76, 0.085, 14), paint);
  body.castShadow = true; g.add(body);

  // ---- racing stripes on the hood ----
  // The extruded shell is expanded by the bevel, so the visible hood skin sits 0.085 above the profile line.
  const hoodTop = z => 1.33 - Math.max(0, z - 0.86) * 0.1215;
  for (const sx of [-1, 1]) {
    const cs = mesh(new THREE.BoxGeometry(0.23, 0.016, 1.04), stripe, sx * 0.245, hoodTop(1.4) + 0.008, 1.4, 0.1215, 0, 0);
    g.add(cs);
    const p1 = mesh(new THREE.BoxGeometry(0.036, 0.014, 1.04), pin, sx * 0.392, hoodTop(1.4) + 0.006, 1.4, 0.1215, 0, 0);
    g.add(p1);
    const p2 = mesh(new THREE.BoxGeometry(0.036, 0.014, 1.04), pin, sx * 0.098, hoodTop(1.4) + 0.006, 1.4, 0.1215, 0, 0);
    g.add(p2);
  }
  // hood vents
  for (const sx of [-1, 1]) {
    for (const dz of [-0.11, 0.0, 0.11]) {
      g.add(mesh(new THREE.BoxGeometry(0.24, 0.02, 0.035), dark, sx * 0.68, hoodTop(1.72) + 0.012, 1.72 + dz, 0.1215, 0, 0));
    }
  }

  // ---- boxy cabin: pillars, roof, glass ----
  const beltY = 1.26, roofY = 1.91;
  // A-pillars
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.86, beltY, 0.9], [sx * 0.8, roofY, 0.56], 0.058, 0.052, paint, 10));
    // B / C / D pillars
    for (const pz of [0.14, -0.78, -1.53]) {
      g.add(limb([sx * 0.89, beltY, pz], [sx * 0.875, roofY + 0.01, pz], 0.05, 0.048, paint, 10));
    }
    // belt rail + roof rail
    g.add(limb([sx * 0.9, beltY + 0.03, 0.92], [sx * 0.9, beltY + 0.03, -1.6], 0.045, 0.045, dark, 8));
    g.add(limb([sx * 0.87, roofY - 0.01, 0.52], [sx * 0.87, roofY - 0.01, -1.58], 0.05, 0.05, dark, 8));
    // door seams
    for (const dz of [0.14, -0.78]) g.add(mesh(new THREE.BoxGeometry(0.012, 0.72, 0.018), rubber, sx * 0.97, 0.9, dz));
    // door handles
    for (const dz of [0.3, -0.62]) place(roundedBox(0.03, 0.05, 0.2, 0.02, chrome), sx * 0.978, 1.14, dz);
  }
  // windshield header + cowl
  g.add(limb([-0.82, roofY + 0.01, 0.55], [0.82, roofY + 0.01, 0.55], 0.055, 0.055, paint, 10));
  g.add(limb([-0.88, beltY + 0.02, 0.92], [0.88, beltY + 0.02, 0.92], 0.04, 0.04, dark, 8));

  // roof slab
  const roof = roundedPanel(1.82, 2.28, 0.07, 0.18, 0.04, paint);
  roof.rotation.x = -Math.PI / 2; roof.position.set(0, roofY, -0.38); g.add(roof);
  // roof stripes
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.014, 2.12), stripe, sx * 0.235, roofY + 0.083, -0.38));
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.012, 2.12), pin, sx * 0.372, roofY + 0.082, -0.38));
    g.add(mesh(new THREE.BoxGeometry(0.03, 0.012, 2.12), pin, sx * 0.098, roofY + 0.082, -0.38));
  }
  // rear spoiler lip
  const lip = roundedBox(1.56, 0.07, 0.24, 0.05, paint); lip.position.set(0, roofY + 0.04, -1.62); lip.rotation.x = -0.12; g.add(lip);

  // windshield glass
  const ws = mesh(new THREE.PlaneGeometry(1.52, 0.73), glass, 0, 1.585, 0.73, -0.502, 0, 0, false);
  ws.renderOrder = 3; g.add(ws);
  // windshield trim frame
  for (const sx of [-1, 1]) g.add(limb([sx * 0.82, beltY + 0.03, 0.9], [sx * 0.77, roofY, 0.55], 0.026, 0.026, dark, 8));
  g.add(limb([-0.78, roofY - 0.03, 0.56], [0.78, roofY - 0.03, 0.56], 0.028, 0.028, dark, 8));
  // wipers
  g.add(limb([-0.34, 1.285, 0.915], [0.08, 1.43, 0.835], 0.012, 0.01, dark, 5));
  g.add(limb([0.12, 1.285, 0.915], [0.5, 1.42, 0.84], 0.012, 0.01, dark, 5));

  // side glass (sloped front edge follows the A-pillar)
  const sideGlassShape = new THREE.Shape();
  sideGlassShape.moveTo(0.86, beltY + 0.04);
  sideGlassShape.lineTo(0.575, roofY - 0.04);
  sideGlassShape.lineTo(-1.54, roofY - 0.04);
  sideGlassShape.lineTo(-1.54, beltY + 0.04);
  sideGlassShape.closePath();
  for (const side of [-1, 1]) {
    const sg = mesh(sidePanel(sideGlassShape, 0.872, side, 6), glass, 0, 0, 0, 0, 0, 0, false);
    sg.renderOrder = 3; g.add(sg);
  }
  // rear glass
  const rg = mesh(new THREE.PlaneGeometry(1.48, 0.56), glass, 0, 1.585, -1.59, 0.09, 0, 0, false);
  rg.renderOrder = 3; g.add(rg);
  // rear pillar trim
  for (const sx of [-1, 1]) g.add(limb([sx * 0.77, beltY + 0.03, -1.6], [sx * 0.75, roofY - 0.02, -1.57], 0.028, 0.028, dark, 8));

  // ---- interior: big two-row cabin ----
  g.add(mesh(new THREE.BoxGeometry(1.54, 0.06, 2.42), std('#24201c', { roughness: 0.9 }), 0, 0.68, -0.36));
  // inner door cards
  for (const sx of [-1, 1]) {
    const card = roundedBox(0.045, 0.42, 1.72, 0.05, std('#3a2c22', { roughness: 0.8 }));
    card.position.set(sx * 0.83, 0.98, -0.3); g.add(card);
    const arm = roundedBox(0.055, 0.05, 0.5, 0.02, seatTrim); arm.position.set(sx * 0.81, 1.06, -0.05); g.add(arm);
  }
  // dashboard
  const dash = roundedBox(1.5, 0.2, 0.34, 0.09, dark); dash.position.set(0, 1.13, 0.58); g.add(dash);
  place(roundedBox(1.36, 0.045, 0.3, 0.05, std('#2c3037', { roughness: 0.75 })), 0, 1.24, 0.57);
  // centre touchscreen + vents
  g.add(mesh(new THREE.BoxGeometry(0.36, 0.17, 0.02), std('#0a2530', { emissive: '#2ba7c9', emissiveIntensity: 0.8, roughness: 0.2 }), 0, 1.14, 0.762, -0.12, 0, 0));
  g.add(mesh(new THREE.BoxGeometry(0.39, 0.2, 0.028), dark, 0, 1.14, 0.75, -0.12, 0, 0));
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.07, 0.03), steel, sx * 0.52, 1.16, 0.755, -0.12, 0, 0));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.034), rubber, sx * 0.52, 1.16, 0.76, -0.12, 0, 0));
    g.add(mesh(new THREE.BoxGeometry(0.16, 0.02, 0.034), rubber, sx * 0.52, 1.12, 0.765, -0.12, 0, 0));
  }
  // instrument cluster behind wheel
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.16, 0.02), std('#07141a', { emissive: '#3ac0dd', emissiveIntensity: 0.45, roughness: 0.25 }), -0.38, 1.2, 0.73, -0.25, 0, 0));

  // steering wheel
  const sw = new THREE.Group();
  sw.add(mesh(new THREE.TorusGeometry(0.165, 0.028, 10, 28), rubber));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.52;
    sw.add(mesh(new THREE.BoxGeometry(0.035, 0.16, 0.026), steel, Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0, 0, 0, a - Math.PI / 2));
  }
  sw.add(ell(0.055, 0.055, 0.04, pin, 0, 0, 0.01, 14));
  sw.position.set(-0.38, 1.16, 0.32); sw.rotation.x = -0.42; g.add(sw);
  g.add(limb([-0.38, 1.1, 0.64], [-0.38, 1.15, 0.34], 0.04, 0.034, dark, 10));

  // centre console, shifter, cup holders
  const consoleBox = roundedBox(0.26, 0.2, 1.06, 0.06, dark); consoleBox.position.set(0, 0.8, 0.04); g.add(consoleBox);
  place(roundedBox(0.2, 0.035, 0.72, 0.03, seatTrim), 0, 0.91, -0.08);
  g.add(cyl(0.02, 0.026, 0.2, chrome, 0, 1.0, 0.16, 0, 0, 0, 10));
  g.add(ell(0.055, 0.055, 0.06, rubber, 0, 1.12, 0.16, 14));
  for (const dz of [-0.22, -0.36]) g.add(cyl(0.052, 0.052, 0.03, steel, 0.0, 0.925, dz, 0, 0, 0, 16));
  // rear centre armrest + vents at back of console
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.09, 0.03), rubber, 0, 0.88, -0.5));
  for (const sx of [-0.055, 0.055]) g.add(mesh(new THREE.BoxGeometry(0.07, 0.05, 0.035), steel, sx, 0.88, -0.515));

  // front seats (cognac leather)
  for (const sx of [-1, 1]) {
    const cushion = roundedBox(0.52, 0.13, 0.54, 0.09, seatMat); cushion.position.set(sx * 0.38, 0.86, -0.02); g.add(cushion);
    const back = roundedPanel(0.5, 0.64, 0.14, 0.13, 0.055, seatMat); back.position.set(sx * 0.38, 1.2, -0.34); back.rotation.x = -0.15; g.add(back);
    const backIn = roundedPanel(0.36, 0.48, 0.03, 0.09, 0.02, seatTrim); backIn.position.set(sx * 0.38, 1.2, -0.268); backIn.rotation.x = -0.15; g.add(backIn);
    const backIn2 = roundedPanel(0.29, 0.4, 0.028, 0.07, 0.02, seatMat); backIn2.position.set(sx * 0.38, 1.2, -0.252); backIn2.rotation.x = -0.15; g.add(backIn2);
    const head = roundedBox(0.3, 0.2, 0.14, 0.08, seatMat); head.position.set(sx * 0.38, 1.57, -0.42); head.rotation.x = -0.1; g.add(head);
    for (const px of [-0.14, 0.14]) g.add(cyl(0.018, 0.018, 0.14, chrome, sx * 0.38 + px, 1.48, -0.415, 0, 0, 0, 8));
    // seat bolster
    g.add(ell(0.07, 0.2, 0.25, seatMat, sx * 0.13, 0.98, -0.18, 14));
  }
  // rear bench with three headrests
  const bench = roundedBox(1.22, 0.13, 0.52, 0.09, seatMat); bench.position.set(0, 0.86, -0.92); g.add(bench);
  const benchBack = roundedPanel(1.24, 0.6, 0.14, 0.13, 0.05, seatMat); benchBack.position.set(0, 1.19, -1.24); benchBack.rotation.x = -0.14; g.add(benchBack);
  const benchIn = roundedPanel(1.05, 0.42, 0.03, 0.09, 0.02, seatTrim); benchIn.position.set(0, 1.19, -1.168); benchIn.rotation.x = -0.14; g.add(benchIn);
  const benchIn2 = roundedPanel(0.95, 0.33, 0.028, 0.07, 0.02, seatMat); benchIn2.position.set(0, 1.19, -1.15); benchIn2.rotation.x = -0.14; g.add(benchIn2);
  for (const hx of [-0.4, 0, 0.4]) {
    const hr = roundedBox(0.28, 0.19, 0.13, 0.07, seatMat); hr.position.set(hx, 1.55, -1.32); hr.rotation.x = -0.1; g.add(hr);
    g.add(cyl(0.016, 0.016, 0.13, chrome, hx, 1.46, -1.315, 0, 0, 0, 8));
  }
  // interior mirror + dome light
  place(roundedBox(0.24, 0.065, 0.04, 0.03, dark), 0, 1.78, 0.62);
  place(roundedBox(0.2, 0.03, 0.12, 0.04, std('#fff3cf', { emissive: '#ffe8b0', emissiveIntensity: 0.5 })), 0, 1.84, -0.3);

  // ---- roof rack + LED light bar ----
  const rackY = roofY + 0.115;
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.78, rackY, 0.46], [sx * 0.78, rackY, -1.44], 0.03, 0.03, steel, 8));
    for (const pz of [0.38, -0.5, -1.36]) g.add(limb([sx * 0.78, roofY + 0.03, pz], [sx * 0.78, rackY, pz], 0.028, 0.028, steel, 8));
  }
  for (const pz of [0.38, -0.14, -0.64, -1.14, -1.4]) g.add(limb([-0.8, rackY, pz], [0.8, rackY, pz], 0.026, 0.026, steel, 8));
  // front LED light bar
  const barBase = roundedBox(1.48, 0.11, 0.12, 0.045, dark); barBase.position.set(0, rackY + 0.02, 0.52); g.add(barBase);
  for (const sx of [-1, 1]) g.add(limb([sx * 0.56, rackY - 0.02, 0.52], [sx * 0.56, roofY + 0.06, 0.52], 0.028, 0.028, steel, 8));
  for (const lx of [-0.53, -0.18, 0.18, 0.53]) {
    g.add(mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 20), chrome, lx, rackY + 0.02, 0.585));
    g.add(ell(0.064, 0.064, 0.03, ledMat, lx, rackY + 0.02, 0.588, 16));
  }
  // amber side markers on the light bar
  for (const sx of [-1, 1]) place(roundedBox(0.035, 0.06, 0.03, 0.015, amberMat), sx * 0.71, rackY + 0.02, 0.58);

  // ---- chunky fender flares, rock rails, mud flaps ----
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(mesh(new THREE.TorusGeometry(0.56, 0.092, 8, 20, Math.PI), dark, sx * 0.975, 0.445, sz * 1.27, 0, Math.PI / 2, 0));
      // mud flaps behind the wheels
      const flap = roundedBox(0.32, 0.3, 0.04, 0.035, rubber); flap.position.set(sx * 0.93, 0.34, sz * 1.27 - 0.5); g.add(flap);
    }
    // side step / rock rail
    const step = roundedBox(0.2, 0.07, 2.16, 0.04, dark); step.position.set(sx * 1.0, 0.4, 0.0); g.add(step);
    for (const tz of [-0.8, -0.27, 0.27, 0.8]) g.add(mesh(new THREE.BoxGeometry(0.08, 0.012, 0.34), pin, sx * 1.005, 0.44, tz));
    for (const tz of [-0.9, 0.9]) g.add(limb([sx * 0.92, 0.42, tz], [sx * 1.0, 0.44, tz], 0.04, 0.04, steel, 6));
  }

  // ---- side stripes + ARAT door badges ----
  const badgeTex = plateTexture('ARAT', pal.stripe, '#101216');
  const badgeMat = std('#ffffff', { map: badgeTex, roughness: 0.5 });
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.09, 3.5), stripe, sx * 0.972, 0.985, 0.0));
    g.add(mesh(new THREE.BoxGeometry(0.022, 0.024, 3.5), pin, sx * 0.973, 1.055, 0.0));
    g.add(mesh(new THREE.BoxGeometry(0.022, 0.024, 3.5), pin, sx * 0.973, 0.915, 0.0));
    const badge = mesh(new THREE.PlaneGeometry(0.56, 0.18), badgeMat, sx * 0.986, 0.8, -0.28, 0, sx * Math.PI / 2, 0, false);
    g.add(badge);
  }

  // ---- front end: bumper, bull bar, grille, GTA-style headlights ----
  const fb = roundedPanel(2.0, 0.26, 0.26, 0.09, 0.045, dark); fb.position.set(0, 0.66, 2.12); g.add(fb);
  // silver skid plate
  const skid = roundedPanel(1.04, 0.2, 0.05, 0.05, 0.02, steel); skid.position.set(0, 0.53, 2.22); skid.rotation.x = -0.5; g.add(skid);
  for (let i = -2; i <= 2; i++) g.add(mesh(new THREE.BoxGeometry(0.045, 0.02, 0.12), dark, i * 0.19, 0.505, 2.225, -0.5, 0, 0, false));
  // bull bar
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.44, 0.7, 2.34], [sx * 0.4, 1.19, 2.3], 0.048, 0.044, steel, 10));
    g.add(ell(0.058, 0.058, 0.058, dark, sx * 0.4, 1.21, 2.3, 12));
    // tow hooks
    place(roundedBox(0.08, 0.13, 0.06, 0.03, pin), sx * 0.62, 0.5, 2.31);
    g.add(mesh(new THREE.TorusGeometry(0.055, 0.022, 6, 14, Math.PI), pin, sx * 0.62, 0.45, 2.345, 0, 0, Math.PI));
  }
  for (const by of [0.82, 1.19]) g.add(limb([-0.68, by, 2.32], [0.68, by, 2.32], 0.044, 0.044, steel, 10));
  for (const sx of [-1, 1]) place(roundedBox(0.1, 0.1, 0.1, 0.04, dark), sx * 0.8, 0.82, 2.3);
  // fog lamps in the bumper
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.TorusGeometry(0.072, 0.02, 8, 18), chrome, sx * 0.8, 0.67, 2.302));
    g.add(ell(0.058, 0.058, 0.03, amberMat, sx * 0.8, 0.67, 2.31, 14));
  }
  // grille (sits proud of the bevelled body nose)
  const grFrame = roundedPanel(1.0, 0.4, 0.06, 0.09, 0.025, dark); grFrame.position.set(0, 1.0, 2.15); g.add(grFrame);
  const grIn = roundedPanel(0.88, 0.3, 0.05, 0.05, 0.018, std('#08090b', { roughness: 0.55, metalness: 0.4 })); grIn.position.set(0, 1.0, 2.19); g.add(grIn);
  for (let i = -3; i <= 3; i++) g.add(mesh(new THREE.BoxGeometry(0.03, 0.27, 0.035), chrome, i * 0.11, 1.0, 2.225));
  place(roundedBox(0.18, 0.055, 0.04, 0.02, pin), 0, 1.0, 2.232);

  // headlights — squared LED clusters with twin projectors and a C-shaped DRL, GTA style
  for (const sx of [-1, 1]) {
    const hx = sx * 0.7;
    const housing = roundedBox(0.44, 0.27, 0.08, 0.075, std('#0a0c0f', { roughness: 0.4, metalness: 0.5 }));
    housing.position.set(hx, 1.0, 2.13); g.add(housing);
    // twin projector lenses
    for (const px of [-0.095, 0.075]) {
      g.add(mesh(new THREE.TorusGeometry(0.078, 0.016, 8, 20), chrome, hx + sx * px, 1.0, 2.205));
      g.add(ell(0.066, 0.066, 0.03, headMat, hx + sx * px, 1.0, 2.212, 16));
      g.add(ell(0.028, 0.028, 0.016, std('#ffffff', { emissive: '#ffffff', emissiveIntensity: 1.6 }), hx + sx * px, 1.0, 2.235, 10));
    }
    // bright LED signature: top brow + outer L leg + lower brow
    g.add(mesh(new THREE.BoxGeometry(0.4, 0.034, 0.03), ledMat, hx, 1.115, 2.212));
    g.add(mesh(new THREE.BoxGeometry(0.038, 0.115, 0.03), ledMat, hx + sx * 0.182, 1.06, 2.212));
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03), ledMat, hx + sx * 0.09, 0.897, 2.212));
    // amber corner indicator
    const ind = roundedBox(0.055, 0.085, 0.035, 0.02, amberMat); ind.position.set(sx * 0.93, 0.94, 2.15); g.add(ind);
    // little eyebrow trim above the cluster
    g.add(mesh(new THREE.BoxGeometry(0.47, 0.025, 0.06), paint, hx, 1.158, 2.175, -0.06, 0, 0));
  }
  // front plate on the bumper
  g.add(mesh(new THREE.PlaneGeometry(0.46, 0.15), std('#ffffff', { map: plateTexture('ARAT', '#ece5d3', '#14171a'), roughness: 0.5 }), 0, 0.66, 2.312, 0, 0, 0, false));

  // tow hooks / recovery gear on the roof rack (sand ladder + shovel)
  const ladder = roundedPanel(0.34, 0.9, 0.04, 0.04, 0.02, pin); ladder.rotation.x = -Math.PI / 2; ladder.position.set(0.56, rackY + 0.05, -0.3); g.add(ladder);
  for (const lz of [-0.62, -0.3, 0.02]) g.add(mesh(new THREE.BoxGeometry(0.28, 0.025, 0.045), dark, 0.56, rackY + 0.075, lz));
  g.add(limb([-0.6, rackY + 0.06, -1.28], [-0.6, rackY + 0.06, -0.42], 0.028, 0.028, steel, 8));
  const shovel = roundedBox(0.06, 0.03, 0.62, 0.025, std('#8d6a45', { roughness: 0.75 })); shovel.position.set(-0.6, rackY + 0.09, -0.72); g.add(shovel);
  place(roundedBox(0.13, 0.035, 0.16, 0.04, steel), -0.6, rackY + 0.09, -1.34);

  // ---- mirrors, snorkel, antenna ----
  for (const sx of [-1, 1]) {
    g.add(limb([sx * 0.9, 1.33, 0.68], [sx * 1.13, 1.4, 0.72], 0.03, 0.03, dark, 6));
    const mh = roundedBox(0.09, 0.15, 0.21, 0.045, paint); mh.position.set(sx * 1.16, 1.43, 0.72); g.add(mh);
    g.add(mesh(new THREE.PlaneGeometry(0.045, 0.115), std('#b9d0da', { metalness: 0.7, roughness: 0.08 }), sx * 1.207, 1.43, 0.72, 0, sx * Math.PI / 2, 0, false));
    place(roundedBox(0.04, 0.03, 0.18, 0.015, amberMat), sx * 1.16, 1.355, 0.72);
  }
  // snorkel on the right fender + A pillar
  g.add(limb([1.0, 1.12, 1.02], [1.0, 1.34, 0.92], 0.052, 0.052, dark, 10));
  g.add(limb([1.0, 1.34, 0.92], [1.0, 1.88, 0.68], 0.052, 0.05, dark, 10));
  g.add(limb([1.0, 1.88, 0.68], [1.0, 1.98, 0.62], 0.05, 0.055, dark, 10));
  place(roundedBox(0.15, 0.16, 0.2, 0.04, dark), 1.0, 2.0, 0.61);
  g.add(ell(0.052, 0.066, 0.02, rubber, 1.0, 2.0, 0.715, 12));
  // whip antenna on the rear corner
  g.add(limb([-0.84, 1.96, -1.44], [-0.92, 2.38, -1.62], 0.014, 0.007, dark, 5));
  g.add(ell(0.03, 0.03, 0.03, pin, -0.92, 2.38, -1.62, 8));

  // ---- rear end: bumper, lights, spare wheel ----
  const rb = roundedPanel(2.0, 0.25, 0.24, 0.09, 0.045, dark); rb.position.set(0, 0.65, -2.06); g.add(rb);
  // rear plate recess + plate
  g.add(mesh(new THREE.PlaneGeometry(0.5, 0.16), std('#ffffff', { map: plateTexture('ARAT', '#ece5d3', '#14171a'), roughness: 0.5 }), 0, 0.64, -2.19, 0, Math.PI, 0, false));
  // tail lamp clusters
  for (const sx of [-1, 1]) {
    const th = roundedBox(0.17, 0.4, 0.06, 0.05, std('#0b0c0f', { roughness: 0.5, metalness: 0.4 })); th.position.set(sx * 0.83, 0.99, -2.045); g.add(th);
    const tl = roundedBox(0.11, 0.32, 0.035, 0.04, tailMat); tl.position.set(sx * 0.83, 0.99, -2.078); g.add(tl);
    const tbar = mesh(new THREE.BoxGeometry(0.065, 0.055, 0.02), ledMat, sx * 0.83, 1.07, -2.1); g.add(tbar);
    const tind = roundedBox(0.08, 0.06, 0.03, 0.02, amberMat); tind.position.set(sx * 0.83, 0.84, -2.09); g.add(tind);
    // bumper reflectors
    place(roundedBox(0.16, 0.05, 0.02, 0.02, tailMat), sx * 0.7, 0.64, -2.195);
  }
  // high-mounted third brake light on the spoiler
  const chmsl = roundedBox(0.46, 0.035, 0.04, 0.02, tailMat); chmsl.position.set(0, roofY + 0.085, -1.6); g.add(chmsl);
  // spare wheel mounted on the tailgate
  const spare = makeWheel({ radius: 0.43, width: 0.26, rim: pal.rim, tire: pal.tire, accent: pal.pin, spokes: 6, hubColor: '#d8dcdf' });
  spare.rotation.y = Math.PI / 2; spare.rotation.x = 0;
  spare.position.set(0, 1.07, -2.15); g.add(spare);
  g.add(cyl(0.1, 0.1, 0.12, steel, 0, 1.07, -2.02, Math.PI / 2, 0, 0, 14));
  // rear bumper details: hitch + exhaust + recovery shackle
  place(roundedBox(0.12, 0.12, 0.2, 0.03, steel), 0, 0.56, -2.2);
  g.add(ell(0.06, 0.06, 0.06, chrome, 0, 0.56, -2.31, 12));
  g.add(cyl(0.05, 0.058, 0.34, steel, 0.62, 0.36, -2.12, Math.PI / 2, 0, 0, 14));
  g.add(cyl(0.052, 0.052, 0.12, rubber, 0.62, 0.36, -2.0, Math.PI / 2, 0, 0, 12));
  stats.exhaust.push(new THREE.Vector3(0.62, 0.37, -2.28));
  g.add(mesh(new THREE.TorusGeometry(0.055, 0.022, 6, 14, Math.PI), pin, -0.62, 0.5, -2.2, 0, 0, Math.PI));

  // ---- wheels ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = makeWheel({ radius: 0.44, width: 0.32, rim: pal.rim, tire: pal.tire, accent: pal.pin, spokes: 6, hubColor: '#d8dcdf' });
    w.position.set(sx * 0.925, 0.445, sz * 1.27);
    g.add(w); stats.wheels.push(w);
    (sz > 0 ? stats.frontWheels : stats.rearWheels).push(w);
  }

  // ---- optional driver ----
  if (opts.driver) {
    const d = buildDriver(opts.driver);
    d.scale.setScalar(opts.driver === 'ron' ? 1.02 : 0.97);
    d.position.set(-0.38, 0.02, -0.02);
    g.add(d);
  }

  // Keep decor flag meaningful for parity with other cars (stripes are part of the paint job).
  void decor;
  g.userData = stats;
  return g;
}
