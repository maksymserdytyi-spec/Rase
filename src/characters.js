import * as THREE from '../vendor/three.module.js';
import { TAU, M, mesh, limb, mergeColored } from './utils.js';
import { std, phys, ell, cyl, chain, buildBigFish } from './mat.js';
import { fishScaleTexture, fishSkinTexture, denimTexture } from './textures.js';

/** Blonde hair + golden crown shared by hero and driver. */
function buildCrown(scale = 1) {
  const g = new THREE.Group();
  const gold = std('#f6c453', { metalness: 0.92, roughness: 0.2, emissive: '#3a2500', emissiveIntensity: 0.25 });
  const goldDark = std('#b9862e', { metalness: 0.9, roughness: 0.32 });
  const ruby = std('#e0244a', { metalness: 0.35, roughness: 0.12, emissive: '#7a0618', emissiveIntensity: 0.55 });
  const sapph = std('#2e7de0', { metalness: 0.35, roughness: 0.12, emissive: '#0a2d70', emissiveIntensity: 0.55 });
  const emer = std('#22b46a', { metalness: 0.35, roughness: 0.12, emissive: '#064a26', emissiveIntensity: 0.55 });
  // band
  g.add(cyl(0.205, 0.19, 0.12, gold, 0, 0, 0, 0, 0, 0, 28, true));
  const inner = cyl(0.188, 0.178, 0.12, goldDark, 0, 0, 0, 0, 0, 0, 28, true); inner.material.side = THREE.BackSide; g.add(inner);
  for (const y of [-0.058, 0.058]) {
    const rim = mesh(new THREE.TorusGeometry(0.2, 0.022, 7, 30), gold, 0, y, 0, Math.PI / 2, 0, 0);
    g.add(rim);
  }
  const spikeGeo = new THREE.ConeGeometry(0.058, 0.17, 4);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const front = i === 0;
    const spike = mesh(spikeGeo, gold, Math.sin(a) * 0.188, 0.13, Math.cos(a) * 0.188, 0, a + Math.PI / 4, 0);
    spike.scale.set(front ? 1.25 : 0.95, front ? 1.18 : 0.9, front ? 1.25 : 0.95);
    g.add(spike);
    const gem = [ruby, sapph, emer, sapph, ruby, sapph, emer, sapph][i];
    g.add(ell(0.036, 0.036, 0.024, gem, Math.sin(a) * 0.206, 0.005, Math.cos(a) * 0.206, 10));
    g.add(ell(0.05, 0.05, 0.012, goldDark, Math.sin(a) * 0.196, 0.005, Math.cos(a) * 0.196, 10));
    g.add(ell(0.016, 0.016, 0.016, gold, Math.sin(a) * 0.208, 0.0, Math.cos(a) * 0.208, 8));
    // tiny ball finial on each spike
    g.add(ell(0.023, 0.023, 0.023, gold, Math.sin(a) * 0.188, 0.225 * (front ? 1.15 : 0.88), Math.cos(a) * 0.188, 8));
  }
  g.scale.setScalar(scale);
  return g;
}

/* ============================== RON ============================== */
export function buildRon() {
  const g = new THREE.Group();
  const skin = std('#f0b487', { roughness: 0.62 });
  const skinDark = std('#e09d73', { roughness: 0.65 });
  const hoodTex = fishScaleTexture().clone(); hoodTex.needsUpdate = true; hoodTex.repeat.set(2.6, 2.2);
  const hoodie = std('#ffffff', { map: hoodTex, roughness: 0.86 });
  const hoodiePlain = std('#1a4aae', { roughness: 0.88 });
  const hoodieDark = std('#123785', { roughness: 0.9 });
  const pants = std('#283342', { roughness: 0.92 });
  const boots = std('#3f2c22', { roughness: 0.72 });
  const sole = std('#191512', { roughness: 0.9 });
  const hair = std('#5d3b24', { roughness: 0.75 });
  const white = std('#f8f3e6', { roughness: 0.28 });
  const dark = std('#15110d', { roughness: 0.3 });
  const iris = std('#2e79c7', { roughness: 0.22 });
  const cream = std('#f1e5c8', { roughness: 0.85 });
  const rose = std('#e69577', { roughness: 0.7 });
  const mouthMat = std('#61251f', { roughness: 0.6 });

  // ---- legs & boots ----
  for (const sx of [-1, 1]) {
    g.add(ell(0.21, 0.26, 0.22, pants, sx * 0.25, 0.52, 0, 16));
    g.add(ell(0.2, 0.14, 0.32, boots, sx * 0.26, 0.14, 0.08, 16));
    g.add(ell(0.205, 0.045, 0.33, sole, sx * 0.26, 0.035, 0.085, 16));
    // laces
    for (let i = 0; i < 3; i++) g.add(limb([sx * 0.26 - 0.09, 0.2 + i * 0.01, 0.15 + i * 0.055], [sx * 0.26 + 0.09, 0.2 + i * 0.01, 0.15 + i * 0.055], 0.012, 0.012, cream, 5));
  }
  // ---- big hoodie torso (lathe) ----
  const pts = [
    [0.03, 0.0], [0.36, 0.0], [0.52, 0.09], [0.63, 0.28], [0.69, 0.52], [0.66, 0.76],
    [0.56, 0.96], [0.44, 1.1], [0.33, 1.19], [0.2, 1.23],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), hoodie);
  torso.scale.set(1, 1, 0.8); torso.position.y = 0.42; torso.castShadow = true; g.add(torso);
  // ribbed hem
  const hem = cyl(0.57, 0.55, 0.14, hoodieDark, 0, 0.67, 0, 0, 0, 0, 32, true); hem.scale.z = 0.8; g.add(hem);
  // kangaroo pocket
  const pocket = ell(0.4, 0.2, 0.075, hoodieDark, 0, 0.9, 0.53, 22); pocket.rotation.x = -0.06; g.add(pocket);
  g.add(mesh(new THREE.TorusGeometry(0.33, 0.022, 6, 24, Math.PI * 0.8), hoodiePlain, 0, 0.95, 0.577, -0.06, 0, Math.PI * 0.1));
  // hood collar
  const collar = mesh(new THREE.TorusGeometry(0.31, 0.115, 12, 28), hoodiePlain, 0, 1.66, -0.03, Math.PI / 2, 0, 0);
  collar.scale.set(1.08, 1, 0.88); g.add(collar);
  g.add(ell(0.3, 0.22, 0.22, hoodiePlain, 0, 1.65, -0.3, 18));
  // drawstrings
  for (const sx of [-1, 1]) {
    const s = limb([sx * 0.11, 1.62, 0.3], [sx * 0.13, 1.27, 0.527], 0.018, 0.018, cream, 6); g.add(s);
    g.add(ell(0.03, 0.045, 0.03, cream, sx * 0.132, 1.25, 0.53, 10));
  }
  // little fish-scale chest emblem / gold badge
  g.add(ell(0.075, 0.075, 0.02, std('#f4c553', { metalness: 0.85, roughness: 0.25 }), -0.3, 1.38, 0.47, 14));

  // ---- arms ----
  // left arm (viewer right) holds the fish
  g.add(ell(0.215, 0.215, 0.215, hoodiePlain, 0.5, 1.44, 0.03, 18));
  g.add(chain([[0.5, 1.44, 0.03], [0.84, 1.2, 0.22], [0.9, 1.02, 0.43]], [0.2, 0.175, 0.135], [hoodiePlain, hoodiePlain], 14));
  g.add(mesh(new THREE.TorusGeometry(0.135, 0.035, 8, 18), hoodieDark, 0.888, 1.04, 0.39, 0.55, 0, 0.15));
  g.add(ell(0.145, 0.135, 0.135, skin, 0.91, 0.99, 0.46, 16));
  // right arm (viewer left) rests on belly
  g.add(ell(0.215, 0.215, 0.215, hoodiePlain, -0.5, 1.44, 0.03, 18));
  g.add(chain([[-0.5, 1.44, 0.03], [-0.86, 1.2, 0.13], [-0.5, 1.04, 0.5]], [0.2, 0.175, 0.135], [hoodiePlain, hoodiePlain], 14));
  g.add(ell(0.15, 0.13, 0.13, skin, -0.44, 1.03, 0.55, 16));
  for (let i = 0; i < 3; i++) g.add(ell(0.035, 0.06, 0.045, skinDark, -0.52 + i * 0.07, 1.03, 0.64, 8));

  // ---- head ----
  g.add(cyl(0.19, 0.22, 0.16, skinDark, 0, 1.67, 0.02, 0, 0, 0, 18));
  g.add(ell(0.29, 0.13, 0.22, skin, 0, 1.66, 0.07, 20)); // double chin
  const head = ell(0.315, 0.31, 0.295, skin, 0, 1.9, 0.03, 28); g.add(head);
  for (const sx of [-1, 1]) {
    g.add(ell(0.065, 0.105, 0.06, skin, sx * 0.315, 1.9, 0.02, 12));
    g.add(ell(0.028, 0.055, 0.03, skinDark, sx * 0.33, 1.9, 0.04, 8));
    // eyes
    g.add(ell(0.064, 0.07, 0.03, white, sx * 0.115, 1.94, 0.298, 14));
    g.add(ell(0.036, 0.04, 0.024, iris, sx * 0.115, 1.94, 0.323, 12));
    g.add(ell(0.019, 0.024, 0.018, dark, sx * 0.115, 1.94, 0.342, 10));
    g.add(ell(0.009, 0.009, 0.008, white, sx * 0.105, 1.955, 0.354, 6));
    // eyebrows
    g.add(limb([sx * 0.055, 2.035, 0.3], [sx * 0.19, 2.05, 0.272], 0.026, 0.02, hair, 7));
    // rosy cheeks
    g.add(ell(0.07, 0.045, 0.025, rose, sx * 0.2, 1.83, 0.262, 12));
  }
  // nose
  g.add(ell(0.078, 0.068, 0.085, skin, 0, 1.87, 0.325, 16));
  g.add(ell(0.05, 0.03, 0.035, rose, 0, 1.845, 0.372, 12));
  // big bushy moustache
  for (const sx of [-1, 1]) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 1.815, 0.378), new THREE.Vector3(sx * 0.11, 1.795, 0.385), new THREE.Vector3(sx * 0.235, 1.84, 0.31)
    );
    const st = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.04, 8, false), hair); st.castShadow = true; g.add(st);
    g.add(ell(0.055, 0.04, 0.035, hair, sx * 0.235, 1.84, 0.305, 12));
  }
  // smile
  const smile = mesh(new THREE.TorusGeometry(0.095, 0.018, 6, 16, Math.PI), mouthMat, 0, 1.79, 0.322, 0.05, 0, Math.PI);
  smile.scale.set(1, 0.55, 0.5); g.add(smile);
  // hair cap + sideburns
  g.add(ell(0.325, 0.27, 0.3, hair, 0, 2.0, -0.035, 24));
  g.add(ell(0.09, 0.07, 0.12, hair, -0.13, 2.09, 0.2, 14));
  g.add(ell(0.08, 0.065, 0.11, hair, 0.12, 2.1, 0.19, 14));
  for (const sx of [-1, 1]) g.add(ell(0.055, 0.12, 0.09, hair, sx * 0.292, 1.97, 0.07, 12));

  // ---- the trophy fish ----
  const fishBodyMat = std('#ffffff', { map: fishSkinTexture(), roughness: 0.28, metalness: 0.35 });
  const finMat = std('#176b78', { roughness: 0.4, metalness: 0.25, side: THREE.DoubleSide });
  const fish = buildBigFish(fishBodyMat, finMat);
  fish.position.set(0.93, 0.985, 0.47); fish.rotation.set(0.08, 0.35, -0.26); fish.scale.setScalar(0.9);
  g.add(fish);
  g.userData = { kind: 'ron', headY: 2.22 };
  return g;
}

/* ============================== IRA ============================== */
export function buildIra() {
  const g = new THREE.Group();
  const skin = std('#f6c3a1', { roughness: 0.56 });
  const skinDark = std('#eab08d', { roughness: 0.6 });
  const denimTex = denimTexture().clone(); denimTex.needsUpdate = true; denimTex.repeat.set(2.4, 2.4);
  const denim = std('#ffffff', { map: denimTex, roughness: 0.9 });
  const denimDark = std('#244a7a', { roughness: 0.9 });
  const shirt = std('#1e7f4c', { roughness: 0.8 });
  const shirtDark = std('#156039', { roughness: 0.84 });
  const hair = std('#f2c35a', { roughness: 0.42, metalness: 0.08 });
  const hairLight = std('#ffe08c', { roughness: 0.38, metalness: 0.1 });
  const hairDark = std('#cf9a35', { roughness: 0.5 });
  const leather = std('#5a361f', { roughness: 0.58 });
  const sole = std('#21160f', { roughness: 0.85 });
  const gold = std('#f6c453', { metalness: 0.9, roughness: 0.22 });
  const white = std('#faf5ea', { roughness: 0.25 });
  const iris = std('#2a9a86', { roughness: 0.2 });
  const dark = std('#1a130e', { roughness: 0.3 });
  const lash = std('#2b1b12', { roughness: 0.6 });
  const lipMat = std('#c83c57', { roughness: 0.38 });

  // ---- legs (jeans) ----
  g.add(ell(0.265, 0.21, 0.185, denim, 0, 1.02, 0, 20));
  g.add(chain([[0.15, 1.02, 0.0], [0.17, 0.57, 0.035], [0.17, 0.19, 0.01]], [0.155, 0.115, 0.09], [denim, denim], 14));
  g.add(chain([[-0.15, 1.02, 0.0], [-0.205, 0.59, 0.105], [-0.235, 0.18, 0.045]], [0.155, 0.11, 0.088], [denim, denim], 14));
  // seams & back pockets
  for (const sx of [-1, 1]) {
    const p = mesh(new THREE.BoxGeometry(0.12, 0.13, 0.02), denimDark, sx * 0.125, 0.99, -0.176, -0.1, sx * 0.12, 0); g.add(p);
    const stitch = mesh(new THREE.BoxGeometry(0.1, 0.012, 0.022), std('#d8b16a', { roughness: 0.8 }), sx * 0.125, 1.035, -0.18, -0.1, sx * 0.12, 0); g.add(stitch);
  }
  // boots
  for (const [bx, bz, ry] of [[0.17, 0.075, 0], [-0.235, 0.115, -0.12]]) {
    const boot = new THREE.Group();
    boot.add(ell(0.105, 0.075, 0.22, leather, 0, 0.085, 0.07, 18));
    boot.add(ell(0.108, 0.035, 0.225, sole, 0, 0.032, 0.07, 18));
    boot.add(cyl(0.095, 0.108, 0.2, leather, 0, 0.19, -0.015, 0, 0, 0, 16));
    boot.add(mesh(new THREE.TorusGeometry(0.102, 0.022, 6, 18), std('#3d2414', { roughness: 0.6 }), 0, 0.26, -0.015, Math.PI / 2, 0, 0));
    boot.add(mesh(new THREE.BoxGeometry(0.11, 0.035, 0.03), gold, 0, 0.21, 0.08));
    boot.add(cyl(0.035, 0.045, 0.065, sole, 0, 0.03, -0.1, 0, 0, 0, 10));
    boot.position.set(bx, 0, bz); boot.rotation.y = ry; boot.scale.setScalar(0.95);
    g.add(boot);
  }
  // ---- high-waisted belt ----
  const belt = cyl(0.228, 0.235, 0.075, leather, 0, 1.075, 0, 0, 0, 0, 28, true); belt.scale.z = 0.74; g.add(belt);
  g.add(mesh(new THREE.BoxGeometry(0.095, 0.082, 0.028), gold, 0, 1.075, 0.174));
  g.add(mesh(new THREE.BoxGeometry(0.052, 0.044, 0.032), leather, 0, 1.075, 0.178));
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.1, 0.02), denimDark, sx * 0.148, 1.08, 0.152, 0, sx * 0.45, 0));
  // ---- fitted green shirt (lathe) ----
  const pts = [
    [0.215, 0.0], [0.225, 0.1], [0.245, 0.22], [0.285, 0.35], [0.298, 0.46], [0.282, 0.56], [0.25, 0.64], [0.16, 0.7], [0.09, 0.72],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), shirt);
  torso.scale.set(1, 1, 0.72); torso.position.y = 1.1; torso.castShadow = true; g.add(torso);
  // shirt placket + buttons
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.53, 0.02), shirtDark, 0, 1.39, 0.197, -0.07, 0, 0));
  for (let i = 0; i < 4; i++) g.add(ell(0.017, 0.017, 0.012, std('#f4e6c4', { roughness: 0.5 }), 0, 1.2 + i * 0.115, 0.211 - Math.abs(i - 1.5) * 0.012, 8));
  // collar
  for (const sx of [-1, 1]) {
    const flap = mesh(new THREE.ConeGeometry(0.075, 0.13, 4), shirtDark, sx * 0.09, 1.72, 0.135, 0.22, 0, sx * 0.55);
    flap.scale.set(1, 1, 0.38); g.add(flap);
  }
  // neckline V
  g.add(ell(0.065, 0.075, 0.025, skin, 0, 1.71, 0.145, 12));
  // necklace pendant
  const chainMesh = mesh(new THREE.TorusGeometry(0.105, 0.012, 5, 20, Math.PI), gold, 0, 1.74, 0.12, -0.25, 0, Math.PI); g.add(chainMesh);
  g.add(ell(0.028, 0.034, 0.018, std('#28b9a5', { metalness: 0.3, roughness: 0.15, emissive: '#064a40', emissiveIntensity: 0.4 }), 0, 1.64, 0.185, 10));

  // ---- arms ----
  // left arm (viewer right): hand on hip
  g.add(ell(0.095, 0.095, 0.09, shirt, 0.245, 1.62, 0.0, 16));
  g.add(chain([[0.255, 1.62, 0.0], [0.445, 1.38, 0.015], [0.3, 1.1, 0.075]], [0.088, 0.072, 0.052], [shirt, skin], 12));
  g.add(ell(0.07, 0.07, 0.065, shirtDark, 0.43, 1.39, 0.015, 12));
  g.add(ell(0.058, 0.082, 0.045, skin, 0.275, 1.055, 0.08, 14));
  // right arm (viewer left): relaxed, slightly out
  g.add(ell(0.095, 0.095, 0.09, shirt, -0.245, 1.62, 0.0, 16));
  g.add(chain([[-0.255, 1.62, 0.0], [-0.4, 1.36, 0.03], [-0.37, 1.1, 0.19]], [0.088, 0.07, 0.05], [shirt, skin], 12));
  g.add(ell(0.07, 0.07, 0.065, shirtDark, -0.395, 1.375, 0.028, 12));
  g.add(ell(0.052, 0.078, 0.04, skin, -0.36, 1.05, 0.215, 14));
  for (let i = 0; i < 3; i++) g.add(ell(0.013, 0.045, 0.018, skinDark, -0.39 + i * 0.028, 1.0, 0.225, 6));

  // ---- head & face ----
  g.add(cyl(0.085, 0.1, 0.18, skin, 0, 1.76, 0.015, 0, 0, 0, 16));
  g.add(ell(0.235, 0.24, 0.218, skin, 0, 1.92, 0.035, 28));
  g.add(ell(0.11, 0.085, 0.08, skin, 0, 1.79, 0.18, 16)); // chin
  for (const sx of [-1, 1]) {
    g.add(ell(0.048, 0.062, 0.04, skin, sx * 0.228, 1.93, 0.03, 10));
    // eyes
    g.add(ell(0.06, 0.068, 0.028, white, sx * 0.088, 1.945, 0.22, 14));
    g.add(ell(0.035, 0.04, 0.022, iris, sx * 0.088, 1.945, 0.245, 12));
    g.add(ell(0.018, 0.024, 0.016, dark, sx * 0.088, 1.945, 0.263, 10));
    g.add(ell(0.009, 0.009, 0.007, white, sx * 0.078, 1.96, 0.274, 6));
    // lashes / liner
    const liner = ell(0.069, 0.024, 0.02, lash, sx * 0.092, 2.008, 0.225, 12); liner.rotation.z = -sx * 0.16; g.add(liner);
    // lashes at outer corner
    g.add(limb([sx * 0.145, 2.0, 0.232], [sx * 0.182, 2.025, 0.222], 0.012, 0.004, lash, 5));
    // brow
    g.add(limb([sx * 0.045, 2.045, 0.232], [sx * 0.155, 2.06, 0.208], 0.016, 0.01, hairDark, 6));
    // blush
    g.add(ell(0.055, 0.035, 0.02, std('#f0a492', { roughness: 0.7 }), sx * 0.155, 1.875, 0.205, 10));
    // earrings
    g.add(ell(0.026, 0.026, 0.02, gold, sx * 0.238, 1.875, 0.055, 10));
  }
  g.add(ell(0.035, 0.045, 0.052, skin, 0, 1.88, 0.258, 14));
  g.add(ell(0.03, 0.02, 0.03, skinDark, 0, 1.858, 0.288, 10));
  // lips
  const lips = new THREE.Group();
  const up = ell(0.066, 0.022, 0.03, lipMat, 0, 1.812, 0.228, 16); up.rotation.x = 0.1; lips.add(up);
  lips.add(ell(0.058, 0.027, 0.032, lipMat, 0, 1.79, 0.226, 16));
  lips.add(ell(0.055, 0.006, 0.018, std('#7a1b2e', { roughness: 0.5 }), 0, 1.8, 0.251, 10));
  lips.add(ell(0.018, 0.01, 0.01, std('#ff9db0', { roughness: 0.25 }), -0.018, 1.775, 0.255, 8));
  g.add(lips);

  // ---- blonde hair ----
  g.add(ell(0.275, 0.225, 0.255, hair, 0, 2.075, -0.015, 26));
  // side-swept fringe
  const fringe1 = ell(0.2, 0.075, 0.1, hairLight, -0.075, 2.09, 0.17, 18); fringe1.rotation.z = 0.3; fringe1.rotation.x = -0.2; g.add(fringe1);
  const fringe2 = ell(0.115, 0.06, 0.085, hair, 0.135, 2.09, 0.175, 16); fringe2.rotation.z = -0.45; fringe2.rotation.x = -0.15; g.add(fringe2);
  // face-framing locks
  const lockL = ell(0.068, 0.265, 0.1, hair, -0.235, 1.87, 0.085, 18); lockL.rotation.z = 0.12; g.add(lockL);
  const lockR = ell(0.062, 0.24, 0.095, hair, 0.238, 1.88, 0.075, 18); lockR.rotation.z = -0.12; g.add(lockR);
  // long back hair locks
  g.add(ell(0.115, 0.36, 0.1, hair, -0.14, 1.68, -0.155, 18));
  g.add(ell(0.12, 0.42, 0.105, hairLight, 0.0, 1.64, -0.19, 18));
  g.add(ell(0.11, 0.34, 0.095, hair, 0.14, 1.7, -0.15, 18));
  g.add(ell(0.07, 0.24, 0.07, hairDark, -0.085, 1.55, -0.215, 14));
  g.add(ell(0.062, 0.22, 0.065, hair, 0.095, 1.58, -0.21, 14));
  // highlight strands
  g.add(limb([0.19, 2.1, 0.145], [0.28, 1.88, 0.09], 0.018, 0.012, hairLight, 6));
  g.add(limb([-0.12, 2.1, 0.17], [-0.24, 1.9, 0.08], 0.016, 0.012, hairLight, 6));
  // ---- crown ----
  const crown = buildCrown(1.0);
  crown.position.set(0, 2.245, -0.005); crown.rotation.set(-0.1, 0.05, 0.07);
  g.add(crown);
  g.userData = { kind: 'ira', headY: 2.46 };
  return g;
}

export function buildHero(kind) {
  return kind === 'ira' ? buildIra() : buildRon();
}

/** Seated upper-body driver used inside convertibles. Origin near lap height. */
export function buildDriver(kind) {
  const g = new THREE.Group();
  const skin = std('#f0b487', { roughness: 0.62 });
  const white = std('#f8f3e6', { roughness: 0.25 });
  const dark = std('#17120d', { roughness: 0.3 });
  if (kind === 'ira') {
    const shirt = std('#1e7f4c', { roughness: 0.8 });
    const hair = std('#f2c35a', { roughness: 0.45 });
    const hairLight = std('#ffe08c', { roughness: 0.42 });
    const skinSm = std('#f6c3a1', { roughness: 0.58 });
    g.add(ell(0.25, 0.3, 0.18, shirt, 0, 0.86, 0, 18));
    g.add(ell(0.09, 0.1, 0.09, shirt, 0.24, 1.08, 0.02, 12));
    g.add(ell(0.09, 0.1, 0.09, shirt, -0.24, 1.08, 0.02, 12));
    // arms to wheel
    g.add(limb([0.25, 1.08, 0.03], [0.31, 0.9, 0.21], 0.075, 0.06, shirt, 10));
    g.add(limb([0.31, 0.9, 0.21], [0.16, 0.88, 0.36], 0.055, 0.045, skinSm, 10));
    g.add(limb([-0.25, 1.08, 0.03], [-0.31, 0.9, 0.21], 0.075, 0.06, shirt, 10));
    g.add(limb([-0.31, 0.9, 0.21], [-0.16, 0.88, 0.36], 0.055, 0.045, skinSm, 10));
    g.add(ell(0.065, 0.06, 0.065, skinSm, 0.16, 0.88, 0.37, 10));
    g.add(ell(0.065, 0.06, 0.065, skinSm, -0.16, 0.88, 0.37, 10));
    // neck + head
    g.add(cyl(0.075, 0.085, 0.15, skinSm, 0, 1.19, 0.01, 0, 0, 0, 14));
    g.add(ell(0.19, 0.2, 0.185, skinSm, 0, 1.36, 0.025, 22));
    // simple face
    for (const sx of [-1, 1]) {
      g.add(ell(0.042, 0.05, 0.022, white, sx * 0.072, 1.385, 0.185, 10));
      g.add(ell(0.023, 0.03, 0.016, std('#2a9a86', { roughness: 0.25 }), sx * 0.072, 1.385, 0.202, 8));
      g.add(ell(0.011, 0.016, 0.01, dark, sx * 0.072, 1.385, 0.213, 6));
      g.add(ell(0.055, 0.018, 0.016, std('#2b1b12', { roughness: 0.6 }), sx * 0.075, 1.432, 0.19, 8));
    }
    g.add(ell(0.026, 0.034, 0.04, skinSm, 0, 1.335, 0.21, 10));
    g.add(ell(0.05, 0.02, 0.022, std('#c83c57', { roughness: 0.4 }), 0, 1.275, 0.198, 10));
    // hair
    g.add(ell(0.215, 0.185, 0.205, hair, 0, 1.48, -0.015, 20));
    g.add(ell(0.155, 0.062, 0.08, hairLight, -0.055, 1.49, 0.145, 14));
    g.add(ell(0.065, 0.235, 0.09, hair, -0.2, 1.32, 0.055, 14));
    g.add(ell(0.065, 0.235, 0.09, hair, 0.2, 1.32, 0.055, 14));
    g.add(ell(0.17, 0.27, 0.09, hair, 0, 1.27, -0.16, 14));
    // crown
    const c = buildCrown(0.72);
    c.position.set(0, 1.64, 0); c.rotation.set(-0.08, 0.05, 0.06); g.add(c);
  } else {
    const hoodTex = fishScaleTexture().clone(); hoodTex.needsUpdate = true; hoodTex.repeat.set(2, 1.6);
    const hoodie = std('#ffffff', { map: hoodTex, roughness: 0.86 });
    const hoodiePlain = std('#1a4aae', { roughness: 0.88 });
    const hair = std('#5d3b24', { roughness: 0.75 });
    g.add(ell(0.35, 0.34, 0.26, hoodie, 0, 0.87, -0.01, 20));
    g.add(ell(0.21, 0.2, 0.19, hoodiePlain, 0, 1.18, -0.03, 16));
    g.add(mesh(new THREE.TorusGeometry(0.23, 0.085, 10, 22), hoodiePlain, 0, 1.16, 0, Math.PI / 2, 0, 0));
    for (const sx of [-1, 1]) {
      g.add(ell(0.14, 0.14, 0.14, hoodiePlain, sx * 0.31, 1.07, 0.02, 14));
      g.add(limb([sx * 0.31, 1.07, 0.03], [sx * 0.33, 0.9, 0.21], 0.125, 0.105, hoodiePlain, 12));
      g.add(limb([sx * 0.33, 0.9, 0.21], [sx * 0.16, 0.87, 0.36], 0.1, 0.085, hoodiePlain, 12));
      g.add(ell(0.085, 0.075, 0.08, skin, sx * 0.16, 0.87, 0.375, 10));
    }
    g.add(ell(0.255, 0.245, 0.24, skin, 0, 1.42, 0.02, 22));
    for (const sx of [-1, 1]) {
      g.add(ell(0.052, 0.055, 0.026, white, sx * 0.09, 1.455, 0.225, 10));
      g.add(ell(0.027, 0.031, 0.02, std('#2e79c7', { roughness: 0.25 }), sx * 0.09, 1.455, 0.245, 8));
      g.add(ell(0.014, 0.018, 0.012, dark, sx * 0.09, 1.455, 0.26, 6));
      g.add(limb([sx * 0.04, 1.53, 0.225], [sx * 0.15, 1.54, 0.2], 0.022, 0.017, hair, 6));
    }
    g.add(ell(0.06, 0.052, 0.065, skin, 0, 1.395, 0.24, 12));
    for (const sx of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 1.355, 0.268), new THREE.Vector3(sx * 0.09, 1.34, 0.272), new THREE.Vector3(sx * 0.19, 1.375, 0.22));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.032, 7, false), hair));
    }
    g.add(ell(0.262, 0.22, 0.245, hair, 0, 1.51, -0.025, 22));
    g.add(ell(0.33, 0.09, 0.2, skin, 0, 1.205, 0.06, 14)); // double chin
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
