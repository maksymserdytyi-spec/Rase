import * as THREE from '../vendor/three.module.js';
import { TAU, M, mesh, limb, mergeColored, leafGeometry, extrudeProfile, roundedRectShape } from './utils.js';
import { std, phys, ell, cyl, roundedBox, roundedPanel } from './mat.js';
import { signTexture } from './textures.js';

function taperedTube(curve, radius, taper = 0.78, segments = 26, radial = 10) {
  const geo = new THREE.TubeGeometry(curve, segments, radius, radial, false);
  const pos = geo.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const f = 1 - taper * Math.pow(t, 1.25);
    curve.getPointAt(t, c);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(f).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildNitro() {
  const g = new THREE.Group();
  const tankMat = phys('#12a9bd', { metalness: 0.82, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const tankDark = phys('#0b6f80', { metalness: 0.8, roughness: 0.28, clearcoat: 0.8 });
  const gold = std('#f4c24c', { metalness: 0.92, roughness: 0.2 });
  const red = std('#e0442e', { metalness: 0.45, roughness: 0.35 });
  const dark = std('#1a2025', { metalness: 0.6, roughness: 0.45 });
  const rubber = std('#15181b', { roughness: 0.9 });
  const glow = std('#d6ff4a', { emissive: '#b7ff2e', emissiveIntensity: 1.5, roughness: 0.25 });
  const glass = std('#d8f7f5', { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.4 });

  // base
  g.add(cyl(0.62, 0.68, 0.16, dark, 0, 0.09, 0, 0, 0, 0, 32));
  g.add(mesh(new THREE.TorusGeometry(0.61, 0.035, 8, 42), gold, 0, 0.175, 0, Math.PI / 2, 0, 0));
  g.add(cyl(0.44, 0.46, 0.07, std('#232b30', { metalness: 0.6, roughness: 0.4 }), 0, 0.24, 0, 0, 0, 0, 28));
  // feet
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    g.add(limb([Math.sin(a) * 0.36, 0.28, Math.cos(a) * 0.36], [Math.sin(a) * 0.47, 0.19, Math.cos(a) * 0.47], 0.055, 0.075, gold, 8));
  }
  // tank
  g.add(cyl(0.36, 0.36, 1.16, tankMat, 0, 0.93, 0, 0, 0, 0, 32));
  g.add(ell(0.36, 0.25, 0.36, tankMat, 0, 1.51, 0, 28));
  g.add(ell(0.36, 0.23, 0.36, tankDark, 0, 0.35, 0, 28));
  // gold bands
  for (const y of [0.44, 1.42]) {
    g.add(cyl(0.385, 0.385, 0.085, gold, 0, y, 0, 0, 0, 0, 32));
    g.add(mesh(new THREE.TorusGeometry(0.385, 0.022, 6, 34), std('#ffe08b', { metalness: 0.9, roughness: 0.15 }), 0, y + 0.045, 0, Math.PI / 2, 0, 0));
    g.add(mesh(new THREE.TorusGeometry(0.385, 0.022, 6, 34), std('#b9872c', { metalness: 0.9, roughness: 0.25 }), 0, y - 0.045, 0, Math.PI / 2, 0, 0));
  }
  // glowing sight window (front)
  const winFrame = roundedPanel(0.18, 0.84, 0.08, 0.085, 0.025, gold); winFrame.position.set(-0.1, 0.93, 0.345); g.add(winFrame);
  const win = roundedPanel(0.108, 0.76, 0.06, 0.05, 0.02, glow); win.position.set(-0.1, 0.93, 0.385); g.add(win);
  const winGlass = roundedPanel(0.13, 0.79, 0.02, 0.06, 0.01, glass); winGlass.position.set(-0.1, 0.93, 0.415); g.add(winGlass);
  for (let i = 0; i < 5; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.12, 0.012, 0.012), dark, -0.1, 0.62 + i * 0.155, 0.427));
  }
  // bubbles inside window
  for (let i = 0; i < 6; i++) {
    const b = ell(0.02 + (i % 3) * 0.008, 0.02 + (i % 2) * 0.008, 0.012, std('#f6ffd8', { emissive: '#ecffb0', emissiveIntensity: 1.2 }), -0.1 + Math.sin(i * 2.3) * 0.03, 0.62 + i * 0.125, 0.43, 8);
    g.add(b);
  }
  // pressure gauge
  g.add(cyl(0.135, 0.135, 0.05, gold, 0.17, 1.12, 0.335, Math.PI / 2, 0, 0, 22));
  g.add(cyl(0.108, 0.108, 0.025, std('#f7f2e2', { roughness: 0.35 }), 0.17, 1.12, 0.368, Math.PI / 2, 0, 0, 22));
  g.add(limb([0.17, 1.12, 0.386], [0.21, 1.165, 0.39], 0.012, 0.008, red, 5));
  g.add(ell(0.022, 0.022, 0.02, dark, 0.17, 1.12, 0.39, 8));
  // label plate
  const lbl = mesh(new THREE.PlaneGeometry(0.62, 0.22), std('#ffffff', { map: signTexture({ title: 'НЕКТАР', sub: 'N₂O · ТУРБО', bg: '#0a5967', fg: '#f6ffdf', accent: '#d6ff4a', border: true }), roughness: 0.45 }), 0.03, 0.72, 0.305, -0.03, 0, 0, false);
  lbl.scale.set(0.74, 0.74, 1); g.add(lbl);
  // valve + handwheel
  g.add(cyl(0.15, 0.18, 0.14, dark, 0, 1.76, 0, 0, 0, 0, 24));
  g.add(cyl(0.075, 0.085, 0.24, gold, 0, 1.92, 0, 0, 0, 0, 18));
  g.add(mesh(new THREE.TorusGeometry(0.21, 0.038, 10, 30), red, 0, 2.02, 0, Math.PI / 2, 0, 0));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    g.add(limb([0, 2.02, 0], [Math.cos(a) * 0.2, 2.02, Math.sin(a) * 0.2], 0.025, 0.025, red, 6));
  }
  g.add(ell(0.06, 0.05, 0.06, gold, 0, 2.05, 0, 12));
  // hoses
  const h1 = new THREE.CatmullRomCurve3([new THREE.Vector3(0.06, 2.0, 0.02), new THREE.Vector3(0.42, 1.95, 0.18), new THREE.Vector3(0.63, 1.55, 0.26), new THREE.Vector3(0.59, 1.05, 0.3), new THREE.Vector3(0.44, 0.7, 0.36)]);
  const hose1 = new THREE.Mesh(new THREE.TubeGeometry(h1, 28, 0.045, 8, false), rubber); hose1.castShadow = true; g.add(hose1);
  g.add(mesh(new THREE.TorusGeometry(0.05, 0.025, 6, 14), gold, 0.44, 0.69, 0.36, 0, 0, 0.4));
  const h2 = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.07, 2.0, -0.02), new THREE.Vector3(-0.46, 1.9, -0.12), new THREE.Vector3(-0.58, 1.35, -0.2), new THREE.Vector3(-0.4, 0.75, -0.28)]);
  const hose2 = new THREE.Mesh(new THREE.TubeGeometry(h2, 22, 0.035, 8, false), rubber); hose2.castShadow = true; g.add(hose2);
  // fins
  const finMat = tankDark;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 3;
    const fin = roundedBox(0.07, 0.36, 0.28, 0.04, finMat);
    fin.position.set(Math.sin(a) * 0.42, 0.42, Math.cos(a) * 0.42); fin.rotation.y = a; fin.rotation.z = 0.25 * Math.sin(a); g.add(fin);
    g.add(mesh(new THREE.BoxGeometry(0.075, 0.05, 0.27), gold, Math.sin(a) * 0.42, 0.57, Math.cos(a) * 0.42, 0, a, 0));
  }
  // little sparks
  const sparkMat = std('#e4ff7a', { emissive: '#d0ff40', emissiveIntensity: 2 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.1;
    g.add(ell(0.022, 0.022, 0.022, sparkMat, Math.sin(a) * 0.5, 1.25 + (i % 4) * 0.19, Math.cos(a) * 0.3, 8));
  }
  return g;
}

function buildJaguar() {
  const g = new THREE.Group();
  const gold = phys('#ffc94d', { metalness: 0.92, roughness: 0.18, clearcoat: 0.6, emissive: '#3d2400', emissiveIntensity: 0.3 });
  const goldDark = std('#b47f25', { metalness: 0.9, roughness: 0.3 });
  const stone = phys('#15251f', { metalness: 0.25, roughness: 0.5, clearcoat: 0.5 });
  const jade = phys('#0d6b4f', { metalness: 0.3, roughness: 0.2, clearcoat: 0.9, emissive: '#05271c', emissiveIntensity: 0.5 });
  const jadeLight = std('#2ed69a', { emissive: '#16b57f', emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.2 });
  const black = std('#121512', { roughness: 0.7 });

  // pedestal
  g.add(cyl(0.72, 0.8, 0.2, stone, 0, 0.1, 0, 0, 0, 0, 40));
  g.add(mesh(new THREE.TorusGeometry(0.71, 0.045, 9, 46), gold, 0, 0.2, 0, Math.PI / 2, 0, 0));
  g.add(cyl(0.56, 0.62, 0.12, jade, 0, 0.27, 0, 0, 0, 0, 36));
  g.add(mesh(new THREE.TorusGeometry(0.55, 0.03, 8, 40), goldDark, 0, 0.335, 0, Math.PI / 2, 0, 0));
  // jaguar rosettes on jade disc
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.2, r = 0.4 + (i % 2) * 0.07;
    g.add(ell(0.05, 0.012, 0.036, black, Math.sin(a) * r, 0.336, Math.cos(a) * r, 8));
  }
  // claw curves
  const claws = [
    [[-0.34, 0.3, 0.02], [-0.55, 0.85, 0.06], [-0.42, 1.46, 0.22], [-0.1, 1.86, 0.4]],
    [[-0.04, 0.32, -0.08], [-0.1, 0.95, -0.02], [0.0, 1.6, 0.18], [0.06, 2.1, 0.42]],
    [[0.3, 0.3, 0.0], [0.55, 0.8, 0.02], [0.47, 1.36, 0.17], [0.2, 1.74, 0.36]],
  ];
  claws.forEach((pts, i) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const geo = taperedTube(curve, i === 1 ? 0.105 : 0.095, 0.82, 30, 12);
    const m = new THREE.Mesh(geo, gold); m.castShadow = true; g.add(m);
    // sharpened tip
    const end = curve.getPointAt(1), tan = curve.getTangentAt(1).normalize();
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.3, 10), std('#fff1c4', { metalness: 0.95, roughness: 0.08, emissive: '#4a3000', emissiveIntensity: 0.35 }));
    tip.position.copy(end).addScaledVector(tan, 0.11); tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan); tip.castShadow = true; g.add(tip);
    // base ferrule
    const start = curve.getPointAt(0);
    g.add(mesh(new THREE.TorusGeometry(i === 1 ? 0.145 : 0.135, 0.04, 8, 26), goldDark, start.x, start.y + 0.02, start.z, Math.PI / 2, 0, 0));
    // glowing rune on claw
    const mid = curve.getPointAt(0.52);
    g.add(ell(0.035, 0.09, 0.025, jadeLight, mid.x - 0.07, mid.y, mid.z + 0.03, 10));
  });
  // energy gem + swirls
  g.add(ell(0.15, 0.13, 0.12, jadeLight, 0, 0.44, 0.42, 18));
  g.add(mesh(new THREE.TorusGeometry(0.17, 0.03, 8, 26), gold, 0, 0.44, 0.41, 0.2, 0, 0));
  for (const sx of [-1, 1]) {
    const swirl = mesh(new THREE.TorusGeometry(0.15, 0.03, 7, 20, Math.PI * 1.35), gold, sx * 0.48, 0.42, 0.24, 0.3, -sx * 0.55, sx * 0.6);
    g.add(swirl);
  }
  // floating embers
  const emberMat = std('#ffd66a', { emissive: '#ffb936', emissiveIntensity: 1.6, roughness: 0.3 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    g.add(ell(0.025, 0.025, 0.025, emberMat, Math.sin(a) * (0.42 + (i % 3) * 0.1), 0.8 + (i % 5) * 0.28, Math.cos(a) * 0.32, 8));
  }
  return g;
}

function buildTotem() {
  const g = new THREE.Group();
  const wood = std('#6b4126', { roughness: 0.68, metalness: 0.04 });
  const woodDark = std('#3c2214', { roughness: 0.75 });
  const woodLight = std('#a16a3a', { roughness: 0.62 });
  const teal = std('#1a9d97', { roughness: 0.4, metalness: 0.2 });
  const orange = std('#f0762c', { roughness: 0.42, metalness: 0.15 });
  const red = std('#cf3a2f', { roughness: 0.45 });
  const gold = std('#f6c453', { metalness: 0.9, roughness: 0.2 });
  const cream = std('#f4ead2', { roughness: 0.45 });
  const black = std('#160f0b', { roughness: 0.85 });
  const eyeMat = std('#ffb62e', { emissive: '#ff8a0a', emissiveIntensity: 2.0, roughness: 0.2 });
  const leafMat = (c) => std(c, { roughness: 0.65, metalness: 0.08, side: THREE.DoubleSide });

  // stone + wooden base
  g.add(cyl(0.68, 0.76, 0.16, std('#232b28', { roughness: 0.85 }), 0, 0.08, 0, 0, 0, 0, 32));
  g.add(mesh(new THREE.TorusGeometry(0.67, 0.035, 8, 40), gold, 0, 0.16, 0, Math.PI / 2, 0, 0));
  g.add(cyl(0.5, 0.56, 0.17, woodDark, 0, 0.25, 0, 0, 0, 0, 28));
  // head block
  g.add(cyl(0.35, 0.43, 1.08, wood, 0, 0.86, 0, 0, 0, 0, 22));
  // carved brow
  const brow = roundedBox(0.78, 0.15, 0.28, 0.06, woodDark); brow.position.set(0, 1.17, 0.26); g.add(brow);
  // forehead band
  g.add(cyl(0.375, 0.385, 0.12, teal, 0, 1.28, 0, 0, 0, 0, 24));
  g.add(mesh(new THREE.TorusGeometry(0.38, 0.025, 6, 28), gold, 0, 1.22, 0, Math.PI / 2, 0, 0));
  // eye sockets + glowing eyes
  for (const sx of [-1, 1]) {
    g.add(ell(0.125, 0.1, 0.06, black, sx * 0.17, 1.04, 0.32, 16));
    g.add(ell(0.072, 0.065, 0.055, eyeMat, sx * 0.17, 1.04, 0.355, 14));
    g.add(ell(0.025, 0.05, 0.03, black, sx * 0.17, 1.04, 0.395, 10));
    // cheek swirls
    g.add(mesh(new THREE.TorusGeometry(0.105, 0.032, 7, 20, Math.PI * 1.45), orange, sx * 0.29, 0.84, 0.27, 0, -sx * 0.45, sx * 0.7));
    // ear discs
    g.add(mesh(new THREE.TorusGeometry(0.105, 0.038, 8, 24), gold, sx * 0.42, 1.0, 0.02, 0, Math.PI / 2, 0));
    g.add(ell(0.05, 0.09, 0.09, red, sx * 0.42, 1.0, 0.02, 12));
    g.add(limb([sx * 0.42, 0.9, 0.02], sx * 0.42 < 0 ? [sx * 0.42, 0.72, 0.02] : [sx * 0.42, 0.72, 0.02], 0.022, 0.022, gold, 6));
    // dangling feathers
    const dangle = new THREE.Mesh(leafGeometry(0.3, 0.07, 0.1), leafMat(sx < 0 ? '#2eb7a9' : '#f6c453'));
    dangle.rotation.x = Math.PI; dangle.rotation.z = sx * 0.2; dangle.position.set(sx * 0.42, 0.72, 0.02); g.add(dangle);
    g.add(ell(0.04, 0.04, 0.04, gold, sx * 0.42, 0.72, 0.02, 8));
  }
  // nose
  const nose = ell(0.11, 0.25, 0.15, woodLight, 0, 0.87, 0.38, 18); nose.rotation.x = 0.1; g.add(nose);
  g.add(ell(0.065, 0.07, 0.07, woodDark, 0, 1.08, 0.42, 12));
  // mouth
  const mouth = roundedBox(0.54, 0.24, 0.13, 0.09, black); mouth.position.set(0, 0.55, 0.33); g.add(mouth);
  for (let i = 0; i < 5; i++) {
    const tx = -0.2 + i * 0.1;
    g.add(mesh(new THREE.BoxGeometry(0.082, 0.09, 0.06), cream, tx, 0.625, 0.405, 0.05, 0, 0));
    if (i < 4) g.add(mesh(new THREE.BoxGeometry(0.078, 0.075, 0.055), cream, tx + 0.05, 0.485, 0.405, -0.05, 0, 0));
  }
  g.add(ell(0.15, 0.045, 0.05, red, 0, 0.52, 0.4, 14));
  // lip ring gold
  g.add(mesh(new THREE.TorusGeometry(0.275, 0.035, 8, 30), orange, 0, 0.55, 0.36, 0, 0, 0));
  // chin + base paint
  g.add(cyl(0.39, 0.42, 0.12, teal, 0, 0.4, 0, 0, 0, 0, 24));
  g.add(mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 30), gold, 0, 0.46, 0, Math.PI / 2, 0, 0));
  // feather crown
  const fCols = ['#1a9d97', '#f0762c', '#f6c453', '#cf3a2f', '#2fb5a5', '#f6c453', '#f0762c'];
  for (let i = 0; i < 7; i++) {
    const k = i - 3;
    const pivot = new THREE.Group();
    const feather = new THREE.Mesh(leafGeometry(1.05 - Math.abs(k) * 0.075, 0.17, 0.14), leafMat(fCols[i]));
    feather.castShadow = true; pivot.add(feather);
    pivot.position.set(k * 0.075, 1.42, -0.02);
    pivot.rotation.z = -k * 0.2;
    pivot.rotation.x = -0.16 - Math.abs(k) * 0.025;
    pivot.rotation.y = k * 0.16;
    g.add(pivot);
    g.add(ell(0.052, 0.052, 0.052, gold, k * 0.075, 1.43, -0.02, 10));
  }
  // top knot gold band
  g.add(cyl(0.38, 0.385, 0.09, woodDark, 0, 1.4, 0, 0, 0, 0, 24));
  g.add(mesh(new THREE.TorusGeometry(0.385, 0.035, 8, 30), gold, 0, 1.45, 0, Math.PI / 2, 0, 0));
  // floating charms
  const charmMat = std('#ffe27a', { emissive: '#ffc83a', emissiveIntensity: 1.2, roughness: 0.3, metalness: 0.4 });
  for (let i = 0; i < 8; i++) {
    const a = i * 2.3;
    g.add(ell(0.024, 0.024, 0.024, charmMat, Math.sin(a) * (0.5 + (i % 2) * 0.1), 0.6 + (i % 5) * 0.3, Math.cos(a) * 0.32, 8));
  }
  return g;
}

export function buildExtra(kind) {
  if (kind === 'jaguar') return buildJaguar();
  if (kind === 'totem') return buildTotem();
  return buildNitro();
}
