import * as THREE from '../vendor/three.module.js';
import { ROAD_HALF, SHOULDER } from './track.js';
import { M, rng, mergeColored, fbm, smoothstep, clamp, TAU, leafGeometry } from './utils.js';
import { roadTextures, groundTextures, shoulderTextures, waterNormalTexture, glowTexture, sunTexture, checkerTexture, signTexture, chevronTexture } from './textures.js';

const POND = { x: 58, z: 17, r: 23 };
const CENTER = { x: 52, z: 8 };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

function vcMat(extra = {}) {
  return new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.9, metalness: 0.0, ...extra });
}

/** Unit cylinder matrix between two points (for branches, trunks, bamboo...). */
function limbMatrix(a, b, r, geo = null) {
  const A = V(a[0], a[1], a[2]), B = V(b[0], b[1], b[2]);
  const d = B.clone().sub(A), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
  const m = new THREE.Matrix4();
  m.compose(A.clone().addScaledVector(d, 0.5), q, V(r, len, r));
  return m;
}

export function buildRaceWorld(scene, track) {
  const rand = rng(88421);
  const world = new THREE.Group();
  world.name = 'race-world';
  scene.add(world);

  // ============================================================
  // Sky, fog, lights
  // ============================================================
  scene.fog = new THREE.FogExp2('#a8c2a0', 0.0062);
  scene.background = new THREE.Color('#8fb8ae');

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      top: { value: new THREE.Color('#1c5b86') },
      mid: { value: new THREE.Color('#8fc2b8') },
      horizon: { value: new THREE.Color('#f0d9a4') },
      sunDir: { value: V(0.48, 0.58, 0.36).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vDir = normalize(wp.xyz - cameraPosition); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sunDir;
      void main(){
        float h = clamp(vDir.y, -0.15, 1.0);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.18, h));
        col = mix(col, top, smoothstep(0.16, 0.72, h));
        float sd = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += vec3(1.0,0.82,0.52) * (pow(sd, 90.0)*0.9 + pow(sd, 8.0)*0.22);
        float below = smoothstep(0.02, -0.12, h);
        col = mix(col, horizon*0.8, below);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 18), skyMat);
  sky.position.set(CENTER.x, 0, CENTER.z);
  sky.frustumCulled = false;
  sky.renderOrder = -20;
  world.add(sky);

  const sunDir = V(0.48, 0.58, 0.36).normalize();
  const hemi = new THREE.HemisphereLight('#c9ecff', '#273a1c', 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe3b0', 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -42; sun.shadow.camera.right = 42;
  sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  sun.position.copy(sunDir).multiplyScalar(85).add(V(CENTER.x, 0, CENTER.z));
  sun.target.position.set(CENTER.x, 0, CENTER.z);
  scene.add(sun); scene.add(sun.target);
  // A soft cool fill from the opposite side keeps cars readable in shade.
  const fill = new THREE.DirectionalLight('#8fd4ff', 0.55);
  fill.position.set(-40, 30, -50);
  scene.add(fill);

  // Visible sun disc with glow
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), transparent: true, opacity: 0.95, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  sunSprite.scale.setScalar(110);
  sunSprite.position.copy(sunDir).multiplyScalar(470).add(V(CENTER.x, 40, CENTER.z));
  world.add(sunSprite);

  // ============================================================
  // Terrain height helper
  // ============================================================
  const nearestCache = new Map();
  function roadInfo(x, z) {
    return track.project(x, z, -1, track.N);
  }
  function terrainHeight(x, z) {
    const key = Math.round(x * 2) + ':' + Math.round(z * 2);
    let pr = nearestCache.get(key);
    if (!pr) { pr = roadInfo(x, z); if (nearestCache.size < 30000) nearestCache.set(key, pr); }
    const d = pr.dist;
    const pd = Math.hypot(x - POND.x, z - POND.z);
    const awayPond = smoothstep(POND.r + 3, POND.r + 15, pd);
    const awayRoad = smoothstep(9, 16, d);
    const hills = (2.0 + fbm(x * 0.026 + 11.3, z * 0.024 + 7.1, 4) * 11.0) * smoothstep(15, 46, d) * awayPond;
    const micro = (fbm(x * 0.13 + 3.1, z * 0.13 + 9.4, 2) - 0.5) * 0.55 * smoothstep(7.6, 11.5, d) * awayPond;
    return Math.max(0, hills + micro) * (0.35 + 0.65 * awayRoad);
  }

  // ============================================================
  // Terrain mesh
  // ============================================================
  {
    const SIZE = 560, SEG = 112;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    geo.translate(CENTER.x, 0, CENTER.z);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, terrainHeight(x, z) - 0.02);
    }
    geo.computeVertexNormals();
    const gt = groundTextures();
    const mat = new THREE.MeshStandardMaterial({ map: gt.map, normalMap: gt.normalMap, roughness: 0.95, metalness: 0, color: '#cfd6c4', normalScale: new THREE.Vector2(1.1, 1.1) });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    world.add(terrain);
  }

  // ============================================================
  // Road + shoulders
  // ============================================================
  function buildStrip(inner, outer, y, vScale, material, uvAcross = true) {
    const N = track.N;
    const positions = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const indices = [];
    let vAcc = 0;
    for (let i = 0; i <= N; i++) {
      const idx = i % N, p = track.samples[idx], r = track.right[idx];
      // Outward vector depends on side. For symmetric strip both offsets given relative to center.
      const oL = i === N ? 0 : 0; // unused
      const innerX = p.x + r.x * inner, innerZ = p.z + r.y * inner;
      const outerX = p.x + r.x * outer, outerZ = p.z + r.y * outer;
      if (i > 0) {
        const pp = track.samples[(i - 1) % N];
        vAcc += Math.hypot(p.x - pp.x, p.z - pp.z);
      }
      const k = i * 6;
      positions[k] = innerX; positions[k + 1] = y; positions[k + 2] = innerZ;
      positions[k + 3] = outerX; positions[k + 4] = y; positions[k + 5] = outerZ;
      const u = i * 4;
      uvs[u] = 0; uvs[u + 1] = vAcc / vScale;
      uvs[u + 2] = 1; uvs[u + 3] = vAcc / vScale;
      if (i < N) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        // left->right across the strip where inner<outer
        indices.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  const rt = roadTextures();
  const roadMat = new THREE.MeshStandardMaterial({
    map: rt.map, normalMap: rt.normalMap, roughnessMap: rt.roughnessMap,
    roughness: 0.9, metalness: 0.03, color: '#ffffff', normalScale: new THREE.Vector2(1.35, 1.35),
  });
  const road = buildStrip(-ROAD_HALF, ROAD_HALF, 0.085, 23, roadMat);
  road.name = 'road';
  world.add(road);

  const shoulderMap = shoulderTextures();
  const shoulderMat = new THREE.MeshStandardMaterial({ map: shoulderMap, roughness: 1, metalness: 0, color: '#d8cabc' });
  const shoulderL = buildStrip(-ROAD_HALF - SHOULDER, -ROAD_HALF + 0.12, 0.062, 11, shoulderMat);
  const shoulderR = buildStrip(ROAD_HALF - 0.12, ROAD_HALF + SHOULDER, 0.062, 11, shoulderMat);
  world.add(shoulderL); world.add(shoulderR);

  // Dark mud transition outside shoulders (hides seam with terrain)
  const mudMat = new THREE.MeshStandardMaterial({ color: '#3d3a26', roughness: 1, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false });
  world.add(buildStrip(-ROAD_HALF - SHOULDER - 1.2, -ROAD_HALF - SHOULDER + 0.1, 0.035, 11, mudMat));
  world.add(buildStrip(ROAD_HALF + SHOULDER - 0.1, ROAD_HALF + SHOULDER + 1.2, 0.035, 11, mudMat));

  // Soft warm-brown road edge lines (thin painted / worn strips) for depth at speed
  {
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#e8d9b3', transparent: true, opacity: 0.2, depthWrite: false });
    world.add(buildStrip(ROAD_HALF - 0.14, ROAD_HALF - 0.03, 0.092, 11, edgeMat));
    world.add(buildStrip(-ROAD_HALF + 0.03, -ROAD_HALF + 0.14, 0.092, 11, edgeMat));
  }

  // ============================================================
  // Pond / lagoon with lilies
  // ============================================================
  let waterMat;
  {
    const mud = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 5.2, 64), new THREE.MeshStandardMaterial({ map: shoulderTextures(), color: '#b7a888', roughness: 1 }));
    mud.rotation.x = -Math.PI / 2; mud.position.set(POND.x, 0.045, POND.z); mud.receiveShadow = true; world.add(mud);
    const wn = waterNormalTexture();
    const nm = wn.clone(); nm.needsUpdate = true; nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(3.2, 3.2);
    waterMat = new THREE.MeshPhysicalMaterial({
      color: '#2f7d72', roughness: 0.1, metalness: 0.15, normalMap: nm, normalScale: new THREE.Vector2(0.65, 0.65),
      transparent: true, opacity: 0.9, clearcoat: 1, clearcoatRoughness: 0.06, transmission: 0.0,
      envMapIntensity: 1.1, emissive: '#0b3430', emissiveIntensity: 0.22,
    });
    const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 0.2, 72), waterMat);
    water.rotation.x = -Math.PI / 2; water.position.set(POND.x, 0.13, POND.z); world.add(water);
    // a second subtle inner ring for depth color variation
    const deep = new THREE.Mesh(new THREE.CircleGeometry(POND.r * 0.62, 48), new THREE.MeshBasicMaterial({ color: '#0c403d', transparent: true, opacity: 0.35, depthWrite: false }));
    deep.rotation.x = -Math.PI / 2; deep.position.set(POND.x + 1, 0.135, POND.z - 1); world.add(deep);
  }

  // ============================================================
  // Helper placement functions
  // ============================================================
  const yawAt = idx => track.yawAt(idx);
  const tmpV = new THREE.Vector3();
  function placePoint(idx, lateral, y = 0) {
    return track.posAt(idx, lateral, y, new THREE.Vector3());
  }
  function freeSpot(x, z, minRoad, minPond = 2) {
    const pr = roadInfo(x, z);
    if (pr.dist < minRoad) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + minPond) return false;
    return true;
  }
  function aroundLoop(extraMin, extraMax, side = 0) {
    const idx = rand() * track.N;
    const s = side || (rand() < 0.5 ? -1 : 1);
    return { idx, s, lateral: s * (extraMin + rand() * (extraMax - extraMin)) };
  }

  // ============================================================
  // Start / finish gantry, banners, grid boxes, lights
  // ============================================================
  const startLights = [];
  {
    const g = new THREE.Group();
    const p0 = track.samples[0];
    g.position.copy(p0);
    g.rotation.y = yawAt(0);
    world.add(g);

    const wood = new THREE.MeshStandardMaterial({ color: '#2c2016', roughness: 0.72, metalness: 0.05 });
    const woodLight = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.66 });
    const stone = new THREE.MeshStandardMaterial({ color: '#4d5a4b', roughness: 0.85 });
    const gold = new THREE.MeshStandardMaterial({ color: '#e2b34a', metalness: 0.85, roughness: 0.3 });
    const lime = new THREE.MeshStandardMaterial({ color: '#d8ff5f', emissive: '#9fcb2e', emissiveIntensity: 1.1, roughness: 0.4 });

    const span = (ROAD_HALF + 1.35) * 2;
    const postX = span / 2;
    for (const sx of [-1, 1]) {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 1.5), stone)).position.set(sx * postX, 0.35, 0);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 8.2, 10), wood);
      pillar.position.set(sx * postX, 4.3, 0); pillar.castShadow = true; g.add(pillar);
      for (let k = 0; k < 3; k++) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.5 - k * 0.02, 0.055, 6, 20), gold);
        band.rotation.x = Math.PI / 2; band.position.set(sx * postX, 2 + k * 2.1, 0); g.add(band);
      }
      // diagonal braces
      for (const sz of [-1, 1]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.0, 0.18), woodLight);
        br.position.set(sx * (postX - 0.8), 7.2, sz * 0.6); br.rotation.z = sx * 0.62; g.add(br);
      }
      // lantern on pillar top
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), lime);
      lamp.position.set(sx * postX, 8.72, 0); g.add(lamp);
    }
    // top beam + roof
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.7, 0.95), wood);
    beam.position.set(0, 8.35, 0); beam.castShadow = true; g.add(beam);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(span + 3.4, 0.22, 2.2), stone);
    roof.position.set(0, 9.15, 0); roof.rotation.x = 0.06; g.add(roof);
    for (let i = 0; i < 11; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 2.35), i % 2 ? woodLight : gold);
      slat.position.set(-span / 2 - 0.8 + i * ((span + 1.6) / 10), 9.32, 0); g.add(slat);
    }

    // Banner front + back
    const signTex = signTexture({ title: 'JUNGLE RALLY', sub: 'СЕЛЬВА · СТАРТ · 2 КОЛА', bg: '#0c3228', fg: '#fff4d6', accent: '#d8ff5f', border: true });
    const bannerMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55, metalness: 0.05, emissive: '#0a1a10', emissiveIntensity: 0.35 });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(span - 0.4, 4.2), bannerMat);
    banner.position.set(0, 6.4, -0.5); banner.rotation.y = Math.PI; g.add(banner);
    const bannerBack = new THREE.Mesh(new THREE.PlaneGeometry(span - 0.4, 4.2), bannerMat);
    bannerBack.position.set(0, 6.4, 0.5); g.add(bannerBack);
    // hanging pennants
    const flagCols = ['#d8ff5f', '#ffcf5a', '#ff6b4a', '#7ce8ff', '#a77bff'];
    const flagMat = flagCols.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide }));
    for (let i = 0; i < 15; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.85, 3), flagMat[i % flagMat.length]);
      f.rotation.x = Math.PI; f.position.set(-span / 2 + 0.9 + i * ((span - 1.8) / 14), 8.9, 0.95); g.add(f);
    }
    // Start lights (three round lanterns above banner, controlled by race countdown)
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#3a1410', emissive: '#ff2a1a', emissiveIntensity: 0.25, roughness: 0.35 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 12), mat);
      bulb.position.set((i - 1) * 1.05, 9.62, 0.2); g.add(bulb);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 18), wood);
      housing.rotation.x = Math.PI / 2; housing.position.set((i - 1) * 1.05, 9.62, -0.05); g.add(housing);
      startLights.push({ mat, mesh: bulb });
    }

    // checkered start line on the road
    const chkTex = checkerTexture(14, 2);
    const lineMat = new THREE.MeshStandardMaterial({ map: chkTex, roughness: 0.65, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -2 });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2 - 0.3, 1.5), lineMat);
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.102, 0); line.receiveShadow = true; g.add(line);

    // Grid boxes: 6 slots, two columns, starting ahead of the line
    const whiteMat = new THREE.MeshBasicMaterial({ color: '#f5f1df', transparent: true, opacity: 0.82, depthWrite: false });
    const N = track.N;
    for (let slot = 0; slot < 6; slot++) {
      const row = Math.floor(slot / 2), col = slot % 2;
      const idx = 9 + row * 7 + col * 2.4;
      const lat = col === 0 ? -2.55 : 2.55;
      const p = track.posAt(idx, lat, 0.104);
      const t = track.tangentAt(idx);
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.16), whiteMat);
      mark.position.copy(p);
      // align the plane's local X axis with the track's right vector
      const rr = track.rightAt(idx);
      mark.rotation.set(-Math.PI / 2, 0, Math.atan2(-rr.y, rr.x));
      world.add(mark);
      const mark2 = mark.clone(); mark2.position.copy(track.posAt(idx + 3.2, lat, 0.104)); world.add(mark2);
    }
  }

  // ============================================================
  // Trees, palms, ferns, rocks  (merged for performance)
  // ============================================================
  const trunkItems = [], leafItems = [], rockItems = [], palmTrunkItems = [];
  const trunkGeo = new THREE.CylinderGeometry(0.72, 1, 1, 7, 1);
  const branchGeo = new THREE.CylinderGeometry(0.55, 0.9, 1, 5, 1);
  const canopyGeo = new THREE.SphereGeometry(1, 8, 6);
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const frondGeo = leafGeometry(1, 0.3, 0.24);

  const leafPalette = ['#1d4c2c', '#245c34', '#2c6a39', '#34783f', '#1f5440', '#3d8746', '#2a5e31', '#23512e', '#458f4d'];
  const trunkPalette = ['#3a2b1c', '#463321', '#2e2419', '#4e3b27', '#3d3024'];
  const palmTrunkPalette = ['#5c4a30', '#6a5638', '#4d3e2b'];
  const pick = arr => arr[(rand() * arr.length) | 0];

  function addBroadleaf(x, z, scale = 1, giant = false) {
    const base = terrainHeight(x, z);
    const h = (giant ? 21 + rand() * 7 : 9.5 + rand() * 7.5) * scale;
    const r = (giant ? 0.85 + rand() * 0.45 : 0.3 + rand() * 0.26) * scale;
    const lean = (rand() - 0.5) * 0.08;
    trunkItems.push({ geo: trunkGeo, color: pick(trunkPalette), matrix: M(x, base + h * 0.45, z, lean, rand() * TAU, lean * 0.7, r * 1.05, h * 0.9, r * 1.05) });
    if (giant) {
      // buttress roots
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + rand() * 0.5;
        const rr = 1.5 + rand() * 0.7;
        trunkItems.push({ geo: branchGeo, color: pick(trunkPalette), matrix: limbMatrix([x, base + 1.8, z], [x + Math.cos(a) * rr, base, z + Math.sin(a) * rr], 0.38 * scale) });
      }
    }
    // branches
    const nb = giant ? 4 : 2 + (rand() * 2 | 0);
    for (let i = 0; i < nb; i++) {
      const a = rand() * TAU, len = (giant ? 4.2 : 2.2) + rand() * 2.2;
      const y0 = base + h * (0.62 + rand() * 0.16);
      trunkItems.push({ geo: branchGeo, color: pick(trunkPalette), matrix: limbMatrix([x, y0, z], [x + Math.cos(a) * len, y0 + 1.3 + rand(), z + Math.sin(a) * len], (giant ? 0.28 : 0.14) * scale) });
    }
    // canopy clusters
    const nc = giant ? 9 : 5 + (rand() * 3 | 0);
    const spread = (giant ? 7.2 : 3.0) * scale;
    for (let i = 0; i < nc; i++) {
      const a = (i / nc) * TAU + rand() * 0.8;
      const rad = i === 0 ? 0 : spread * (0.38 + rand() * 0.55);
      const cx = x + Math.cos(a) * rad, cz = z + Math.sin(a) * rad;
      const cy = base + h * (0.86 + rand() * 0.2) + (i === 0 ? 1.2 * scale : 0) - rad * 0.14;
      const cr = (giant ? 4.6 : 2.2) * scale * (0.7 + rand() * 0.45);
      leafItems.push({
        geo: canopyGeo, color: pick(leafPalette),
        matrix: M(cx, cy, cz, rand() * 0.8, rand() * TAU, rand() * 0.6, cr * (0.95 + rand() * 0.4), cr * (0.72 + rand() * 0.3), cr * (0.95 + rand() * 0.4)),
      });
    }
  }

  function addPalm(x, z, scale = 1) {
    const base = terrainHeight(x, z);
    const h = (7.5 + rand() * 4.5) * scale;
    const segs = 5;
    let offX = 0, offZ = 0;
    const bendX = (rand() - 0.5) * 1.6, bendZ = (rand() - 0.5) * 1.6;
    let prev = [x, base, z];
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const p = [x + bendX * t * t, base + h * t, z + bendZ * t * t];
      const r = (0.3 - t * 0.11) * scale;
      palmTrunkItems.push({ geo: trunkGeo, color: pick(palmTrunkPalette), matrix: limbMatrix(prev, p, r) });
      prev = p;
    }
    const top = prev;
    const nf = 9 + (rand() * 2 | 0);
    for (let i = 0; i < nf; i++) {
      const a = (i / nf) * TAU + rand() * 0.35;
      const droop = 0.28 + rand() * 0.4;
      const len = (3.2 + rand() * 1.1) * scale;
      leafItems.push({ geo: frondGeo, color: pick(['#2c6e3b', '#348046', '#256037', '#3e8f4b', '#2a7342']), matrix: M(top[0], top[1] + 0.1, top[2], droop, a, (rand() - 0.5) * 0.3, len, len, len) });
    }
    // coconuts
    for (let i = 0; i < 3; i++) {
      const a = i * 2.2 + rand();
      palmTrunkItems.push({ geo: canopyGeo, color: '#4a3520', matrix: M(top[0] + Math.cos(a) * 0.28, top[1] - 0.25, top[2] + Math.sin(a) * 0.28, 0, 0, 0, 0.22 * scale, 0.24 * scale, 0.22 * scale) });
    }
  }

  function addFern(x, z, scale = 1) {
    const base = terrainHeight(x, z);
    const n = 5 + (rand() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand() * 0.6;
      const len = (0.95 + rand() * 0.75) * scale;
      leafItems.push({ geo: frondGeo, color: pick(['#3a8a4a', '#4a9b54', '#2f7b40', '#5ba85c', '#317a48', '#6aa84f']), matrix: M(x, base + 0.05, z, 0.12 + rand() * 0.35, a, 0, len * 1.25, len, len) });
    }
  }

  function addRock(x, z, scale = 1) {
    const base = terrainHeight(x, z);
    const r = 0.55 + rand() * 0.9;
    rockItems.push({ geo: rockGeo, color: pick(['#5d6058', '#6b695d', '#51574d', '#767162', '#474d45']), matrix: M(x, base + r * 0.28 * scale, z, rand() * 0.6, rand() * TAU, rand() * 0.6, r * 1.25 * scale, r * 0.78 * scale, r * 1.05 * scale) });
    if (rand() > 0.35) {
      // moss cap
      rockItems.push({ geo: canopyGeo, color: pick(['#456b34', '#527a3a', '#3c5f30']), matrix: M(x - r * 0.1, base + r * 0.72 * scale, z + r * 0.06, 0, rand() * TAU, 0, r * 0.72 * scale, r * 0.24 * scale, r * 0.62 * scale) });
    }
  }

  // --- Broadleaf & giant trees: scattered around corridor and across the map
  let placed = 0, guard = 0;
  while (placed < 105 && guard++ < 2000) {
    let x, z;
    if (rand() < 0.68) {
      const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 2.5, ROAD_HALF + SHOULDER + 34);
      const p = track.posAt(idx, lateral); x = p.x; z = p.z;
    } else {
      x = CENTER.x + (rand() - 0.5) * 290; z = CENTER.z + (rand() - 0.5) * 280;
    }
    if (!freeSpot(x, z, ROAD_HALF + SHOULDER + 2.2, 3.5)) continue;
    addBroadleaf(x, z, 0.82 + rand() * 0.5, false);
    placed++;
  }
  // emergent giants further out — striking silhouettes against the sky
  placed = 0; guard = 0;
  while (placed < 16 && guard++ < 800) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 15, ROAD_HALF + SHOULDER + 38);
    const p = track.posAt(idx, lateral);
    if (!freeSpot(p.x, p.z, ROAD_HALF + SHOULDER + 12, 5)) continue;
    addBroadleaf(p.x, p.z, 0.95 + rand() * 0.35, true);
    placed++;
  }
  // Palms line the track
  placed = 0; guard = 0;
  while (placed < 26 && guard++ < 800) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 1.6, ROAD_HALF + SHOULDER + 7.5);
    const p = track.posAt(idx, lateral);
    if (!freeSpot(p.x, p.z, ROAD_HALF + SHOULDER + 1.4, 2.5)) continue;
    addPalm(p.x, p.z, 0.9 + rand() * 0.45);
    placed++;
  }
  // Ferns: thick undergrowth right beside the shoulders
  placed = 0; guard = 0;
  while (placed < 260 && guard++ < 2500) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 0.25, ROAD_HALF + SHOULDER + 9);
    const p = track.posAt(idx, lateral);
    if (!freeSpot(p.x, p.z, ROAD_HALF + SHOULDER + 0.15, 0.3)) continue;
    addFern(p.x, p.z, 0.75 + rand() * 0.75);
    placed++;
  }
  // scattered ferns around the pond and infield
  for (let i = 0; i < 70; i++) {
    const a = rand() * TAU, r = POND.r + 4 + rand() * 12;
    const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r;
    if (freeSpot(x, z, ROAD_HALF + SHOULDER + 2, 2) && Math.hypot(x - POND.x, z - POND.z) > POND.r + 2.4) addFern(x, z, 0.7 + rand() * 0.6);
  }
  // Rocks along shoulders
  placed = 0; guard = 0;
  while (placed < 95 && guard++ < 1200) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 0.1, ROAD_HALF + SHOULDER + 4.5);
    const p = track.posAt(idx, lateral);
    if (Math.hypot(p.x - POND.x, p.z - POND.z) < POND.r + 1.4) continue;
    addRock(p.x, p.z, 0.55 + rand() * 0.85);
    placed++;
  }
  // Rocks around pond rim
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU + rand() * 0.1, r = POND.r + 1.0 + rand() * 2.2;
    addRock(POND.x + Math.cos(a) * r, POND.z + Math.sin(a) * r, 0.55 + rand() * 0.9);
  }

  // Build merged meshes
  {
    const trunks = new THREE.Mesh(mergeColored(trunkItems), vcMat({ roughness: 0.95 }));
    trunks.castShadow = true; trunks.name = 'trunks'; world.add(trunks);
    const palms = new THREE.Mesh(mergeColored(palmTrunkItems), vcMat({ roughness: 0.92 }));
    palms.castShadow = true; world.add(palms);
    const leaves = new THREE.Mesh(mergeColored(leafItems), vcMat({ roughness: 0.86, side: THREE.DoubleSide }));
    leaves.name = 'foliage'; leaves.castShadow = true; leaves.receiveShadow = false; world.add(leaves);
    const rocks = new THREE.Mesh(mergeColored(rockItems), vcMat({ roughness: 0.96 }));
    rocks.castShadow = true; rocks.receiveShadow = true; rocks.name = 'rocks'; world.add(rocks);
  }

  // ============================================================
  // Lily pads & lotus on the lagoon
  // ============================================================
  {
    const padItems = [], bloomItems = [];
    const padGeo = new THREE.CircleGeometry(1, 12);
    for (let i = 0; i < 46; i++) {
      const a = rand() * TAU, r = 4 + rand() * (POND.r - 5.5);
      const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r, s = 0.55 + rand() * 0.75;
      padItems.push({ geo: padGeo, color: pick(['#3c8a46', '#4c9a4f', '#2f7a41', '#68a957']), matrix: M(x, 0.16 + rand() * 0.02, z, -Math.PI / 2, rand() * TAU, 0, s * 1.15, s, s) });
      if (rand() > 0.62) {
        const petal = pick(['#ffd4ec', '#fff2f8', '#f7b6dd', '#ffe6a8']);
        for (let k = 0; k < 6; k++) {
          const pa = (k / 6) * TAU + rand();
          bloomItems.push({ geo: canopyGeo, color: petal, matrix: M(x + Math.cos(pa) * 0.22 * s, 0.34, z + Math.sin(pa) * 0.22 * s, 0.35, pa, 0, 0.34 * s, 0.12 * s, 0.18 * s) });
        }
        bloomItems.push({ geo: canopyGeo, color: '#ffd65a', matrix: M(x, 0.36, z, 0, 0, 0, 0.14 * s, 0.12 * s, 0.14 * s) });
      }
    }
    world.add(new THREE.Mesh(mergeColored(padItems), vcMat({ roughness: 0.8, side: THREE.DoubleSide })));
    world.add(new THREE.Mesh(mergeColored(bloomItems), vcMat({ roughness: 0.75 })));
  }

  // ============================================================
  // Ancient ruins with glowing glyphs
  // ============================================================
  {
    const sites = [
      { frac: 0.17, side: -1, dist: 11.5 }, { frac: 0.38, side: 1, dist: 11.8 },
      { frac: 0.60, side: -1, dist: 12.2 }, { frac: 0.80, side: 1, dist: 11.6 },
      { frac: 0.93, side: -1, dist: 12.5 },
    ];
    const stoneItems = [], glyphMat = new THREE.MeshStandardMaterial({ color: '#8ff5da', emissive: '#39d8b0', emissiveIntensity: 1.7, roughness: 0.35 });
    for (const site of sites) {
      const idx = Math.round(site.frac * track.N);
      const lat = site.side * (ROAD_HALF + SHOULDER + site.dist);
      const p = track.posAt(idx, lat);
      const y0 = terrainHeight(p.x, p.z);
      const yaw = yawAt(idx) + Math.PI / 2;
      const baseM = new THREE.Matrix4().compose(V(p.x, y0, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), V(1, 1, 1));
      const loc = (lx, ly, lz) => V(lx, ly, lz).applyMatrix4(baseM);
      const addBox = (lx, ly, lz, w, h, d, color, rx = 0, ry = 0, rz = 0) => {
        const m = new THREE.Matrix4().compose(loc(lx, ly, lz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, yaw + ry, rz, 'YXZ')), V(w, h, d));
        stoneItems.push({ geo: new THREE.BoxGeometry(1, 1, 1), color, matrix: m });
      };
      const addCyl = (lx, ly, lz, r, h, color, seg = 8) => {
        const m = new THREE.Matrix4().compose(loc(lx, ly, lz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), V(r, h, r));
        stoneItems.push({ geo: new THREE.CylinderGeometry(1, 1, 1, seg), color, matrix: m });
      };
      const colA = '#6f7a68', colB = '#5e6959', colMoss = '#567a40', colDark = '#454f43';
      // paved plinth
      addBox(0, 0.28, 0, 6.4, 0.6, 3.6, colB);
      addBox(0, 0.62, 0, 5.2, 0.25, 2.8, colA);
      // two tall carved pillars + one broken
      for (const lx of [-2.1, 1.9]) {
        addBox(lx, 2.9, 0, 1.15, 4.5, 1.15, colA, 0, 0.02, 0.015);
        addBox(lx, 5.3, 0, 1.45, 0.34, 1.45, colB);
        addBox(lx, 5.62, 0, 1.05, 0.3, 1.05, colA);
        addBox(lx, 5.92, 0, 1.55, 0.26, 1.55, colB);
        // moss caps
        addBox(lx + 0.15, 6.1, 0.1, 1.15, 0.16, 1.1, colMoss, 0.05, 0.3, 0);
      }
      // lintel across the top (one end slipped)
      addBox(0.05, 6.36, 0, 6.4, 0.62, 1.2, colA, 0, 0, 0.05);
      addBox(0.2, 6.76, 0, 6.0, 0.22, 1.05, colMoss, 0, 0.04, 0.055);
      // fallen block
      addBox(-2.9, 0.95, 1.5, 1.25, 0.8, 1.15, colDark, 0.4, 0.35, 0.2);
      addBox(2.7, 0.9, -1.3, 1.0, 0.7, 1.0, colB, 0.1, -0.4, 0.3);
      // glowing glyph column on each pillar
      for (const lx of [-2.1, 1.9]) {
        for (let k = 0; k < 4; k++) {
          const gm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.04), glyphMat);
          gm.position.copy(loc(lx, 1.55 + k * 0.72, -0.6)); gm.rotation.y = yaw;
          world.add(gm);
        }
      }
      // pedestal with glowing orb between pillars
      addBox(0, 1.0, 0, 1.25, 1.2, 1.25, colDark);
      addBox(0, 1.68, 0, 1.6, 0.22, 1.6, colA);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), glyphMat);
      orb.position.copy(loc(0, 2.35, 0)); world.add(orb);
    }
    const ruins = new THREE.Mesh(mergeColored(stoneItems), vcMat({ roughness: 0.92 }));
    ruins.castShadow = true; ruins.receiveShadow = true; ruins.name = 'ruins'; world.add(ruins);
    // warm-teal point light at two ruin sites for local glow
    for (const site of [sites[0], sites[2]]) {
      const idx = Math.round(site.frac * track.N);
      const p = track.posAt(idx, site.side * (ROAD_HALF + SHOULDER + site.dist));
      const l = new THREE.PointLight('#48e6c0', 14, 18, 2);
      l.position.set(p.x, terrainHeight(p.x, p.z) + 2.8, p.z); world.add(l);
    }
  }

  // ============================================================
  // Tiki torches around the circuit
  // ============================================================
  const flames = [];
  {
    const torchSpots = [0.035, 0.11, 0.205, 0.30, 0.40, 0.50, 0.60, 0.70, 0.79, 0.88, 0.955, 0.99];
    const woodMat = new THREE.MeshStandardMaterial({ color: '#4a2f1b', roughness: 0.85 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#c9a25c', roughness: 0.9 });
    const flameMat = new THREE.MeshBasicMaterial({ color: '#ffb53a', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameMat2 = new THREE.MeshBasicMaterial({ color: '#fff3a8', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture('255,160,60'), color: '#ffb347', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    torchSpots.forEach((f, i) => {
      const idx = Math.round(f * track.N);
      const side = i % 2 ? 1 : -1;
      const p = track.posAt(idx, side * (ROAD_HALF + SHOULDER - 0.45));
      const grp = new THREE.Group();
      grp.position.set(p.x, 0.05, p.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 2.35, 8), woodMat); pole.position.y = 1.17; pole.castShadow = true; grp.add(pole);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.14, 0.34, 10), woodMat); bowl.position.y = 2.45; grp.add(bowl);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 6, 16), ropeMat); ring.rotation.x = Math.PI / 2; ring.position.y = 2.58; grp.add(ring);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 8), flameMat); flame.position.y = 2.96; grp.add(flame);
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 7), flameMat2); core.position.y = 2.84; grp.add(core);
      const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(2.6); glow.position.y = 2.95; grp.add(glow);
      world.add(grp);
      flames.push({ grp, flame, core, glow, phase: rand() * 10 });
    });
    // Real lights for the start straight torches only
    for (const i of [0, 1, 11]) {
      const f = flames[i]; const l = new THREE.PointLight('#ffb057', 22, 22, 2); l.position.set(f.grp.position.x, 3.0, f.grp.position.z); world.add(l);
    }
  }

  // ============================================================
  // Roadside signs and chevron boards at the trickiest bends
  // ============================================================
  {
    const chevL = chevronTexture(-1), chevR = chevronTexture(1);
    const mats = new Map();
    const getSignMat = tex => { if (!mats.has(tex)) mats.set(tex, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, emissive: '#11160c', emissiveIntensity: 0.25 })); return mats.get(tex); };
    // find sharp corners, spaced apart
    const corners = [];
    for (let i = 0; i < track.N; i++) {
      const s = track.speedHint[i];
      if (s < 0.84) corners.push({ i, s });
    }
    corners.sort((a, b) => a.s - b.s);
    const picked = [];
    for (const c of corners) {
      if (picked.every(p => Math.abs(track.idxDelta(p, c.i)) > 48)) picked.push(c.i);
      if (picked.length >= 9) break;
    }
    for (const idx of picked) {
      const curv = track.curvatureAt(idx);
      // If turning right (curv < 0) the outer edge is the left side.
      const outerSide = curv < 0 ? -1 : 1;
      const tex = curv < 0 ? chevR : chevL;
      const lat = outerSide * (ROAD_HALF + SHOULDER + 0.9);
      // place at the entry of the corner so drivers see it before turning in
      const eIdx = track.wrap(idx - 9);
      const p = track.posAt(eIdx, lat);
      const yaw = yawAt(eIdx) + Math.PI;
      const grp = new THREE.Group();
      grp.position.set(p.x, 0, p.z); grp.rotation.y = yaw;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.35), getSignMat(tex));
      board.position.y = 2.15; grp.add(board);
      const wood = new THREE.MeshStandardMaterial({ color: '#3a2a1b', roughness: 0.9 });
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.9, 6), wood);
        post.position.set(sx * 0.95, 1.45, -0.06); grp.add(post);
      }
      world.add(grp);
    }

    // Big entrance signs at a few scenic points
    const signSpecs = [
      { frac: 0.055, side: 1, title: 'СЕЛЬВА', sub: '2 КОЛА · 6 ПІЛОТІВ', bg: '#0f3a2c', fg: '#fff4d6', accent: '#d8ff5f' },
      { frac: 0.44, side: -1, title: 'МОКРИЙ ПОВОРОТ', sub: 'ТРИМАЙСЯ ПРАВІШЕ', bg: '#39230e', fg: '#fff1cb', accent: '#ffcf5a' },
      { frac: 0.73, side: 1, title: 'ЛАГУНА ФІАЛОК', sub: 'ЗАПОВІДНА ЗОНА', bg: '#1c1240', fg: '#f6e9ff', accent: '#c79bff' },
    ];
    for (const sp of signSpecs) {
      const idx = Math.round(sp.frac * track.N);
      const lat = sp.side * (ROAD_HALF + SHOULDER + 1.7);
      const p = track.posAt(idx, lat);
      const yaw = yawAt(idx) + Math.PI;
      const grp = new THREE.Group(); grp.position.set(p.x, terrainHeight(p.x, p.z), p.z); grp.rotation.y = yaw;
      const wood = new THREE.MeshStandardMaterial({ color: '#3c2a18', roughness: 0.9 });
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.6, 7), wood); post.position.set(sx * 1.5, 1.8, -0.05); post.castShadow = true; grp.add(post);
      }
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.1), new THREE.MeshStandardMaterial({ map: signTexture(sp), roughness: 0.6, side: THREE.DoubleSide, emissive: '#141a0e', emissiveIntensity: 0.3 }));
      board.position.set(0, 3.15, 0); board.castShadow = true; grp.add(board);
      // little roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 0.8), wood); roof.position.set(0, 4.3, 0); roof.rotation.x = 0.25; grp.add(roof);
      world.add(grp);
    }
  }

  // ============================================================
  // Bamboo clusters (fast merged cylinders) for extra lushness
  // ============================================================
  {
    const items = [];
    const stalkGeo = new THREE.CylinderGeometry(0.075, 0.095, 1, 5, 1);
    placed = 0; guard = 0;
    while (placed < 26 && guard++ < 700) {
      const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 2.8, ROAD_HALF + SHOULDER + 13);
      const p = track.posAt(idx, lateral);
      if (!freeSpot(p.x, p.z, ROAD_HALF + SHOULDER + 2.2, 3)) continue;
      const n = 5 + (rand() * 5 | 0);
      for (let k = 0; k < n; k++) {
        const a = rand() * TAU, rr = rand() * 0.9;
        const bx = p.x + Math.cos(a) * rr, bz = p.z + Math.sin(a) * rr;
        const by = terrainHeight(bx, bz);
        const h = 5.5 + rand() * 5.0, lean = (rand() - 0.5) * 0.6;
        items.push({ geo: stalkGeo, color: pick(['#5b8a3c', '#6c9b46', '#78a64c', '#4f7e38', '#89ab55']), matrix: M(bx, by + h / 2, bz, (rand() - 0.5) * 0.18, rand() * TAU, lean * 0.15, 1, h, 1) });
      }
      placed++;
    }
    world.add(new THREE.Mesh(mergeColored(items), vcMat({ roughness: 0.78 })));
    // Leaf sprays around the bamboo groves, merged separately from the main foliage.
    const late = [];
    for (let i = 0; i < 80; i++) {
      const { idx, lateral } = aroundLoop(ROAD_HALF + SHOULDER + 2.8, ROAD_HALF + SHOULDER + 13);
      const p = track.posAt(idx, lateral);
      if (!freeSpot(p.x, p.z, ROAD_HALF + SHOULDER + 2.2, 3)) continue;
      const gy = terrainHeight(p.x, p.z);
      for (let j = 0; j < 3; j++) late.push({ geo: frondGeo, color: pick(['#7ea94d', '#8db758', '#5e9240', '#6c9b46']), matrix: M(p.x, gy + 4.6 + j * 1.2, p.z, 0.3 + rand() * 0.4, rand() * TAU, 0, 1.2 + rand() * 0.8, 0.7, 1.2) });
    }
    if (late.length) world.add(new THREE.Mesh(mergeColored(late), vcMat({ roughness: 0.86, side: THREE.DoubleSide })));
  }

  // ============================================================
  // Hanging vines and mossy branches over the track (arch canopies)
  // ============================================================
  {
    const vineItems = [];
    const tubeGeos = [];
    for (let k = 0; k < 16; k++) {
      const idx = Math.round((k + 0.4) / 16 * track.N);
      const side = k % 2 ? 1 : -1;
      const p = track.posAt(idx, side * (ROAD_HALF + SHOULDER + 1.8));
      const over = track.posAt(idx, side * 1.5);
      const topY = 8.5 + rand() * 3.2;
      const curve = new THREE.CatmullRomCurve3([
        V(p.x, 0, p.z), V(p.x, topY * 0.55, p.z).lerp(V(over.x, topY, over.z), 0.25),
        V(over.x, topY, over.z), V(over.x + (rand() - 0.5), topY - 1.1, over.z + (rand() - 0.5)),
      ]);
      tubeGeos.push(new THREE.TubeGeometry(curve, 14, 0.075 + rand() * 0.05, 5, false));
    }
    for (const g of tubeGeos) vineItems.push({ geo: g, color: pick(['#3d6a35', '#4d7c3b', '#35602f', '#5a8742']) });
    const vines = new THREE.Mesh(mergeColored(vineItems), vcMat({ roughness: 0.9 }));
    vines.name = 'vines'; world.add(vines);
  }

  // ============================================================
  // Fireflies, drifting pollen, mist cards
  // ============================================================
  const fireflyCount = 260;
  const ffPos = new Float32Array(fireflyCount * 3);
  const ffBase = new Float32Array(fireflyCount * 3);
  const ffPhase = new Float32Array(fireflyCount);
  for (let i = 0; i < fireflyCount; i++) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + 0.5, ROAD_HALF + 19);
    const p = track.posAt(idx, lateral);
    const y = 0.6 + rand() * 6.5;
    ffBase[i * 3] = p.x; ffBase[i * 3 + 1] = y; ffBase[i * 3 + 2] = p.z;
    ffPos[i * 3] = p.x; ffPos[i * 3 + 1] = y; ffPos[i * 3 + 2] = p.z;
    ffPhase[i] = rand() * TAU;
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ size: 0.34, map: glowTexture('230,255,160'), color: '#d9ffa0', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  fireflies.frustumCulled = false; world.add(fireflies);

  // Low mist sprites over the pond and between trees
  const mists = [];
  const mistMat = new THREE.SpriteMaterial({ map: glowTexture('225,240,215'), color: '#d7edd2', transparent: true, opacity: 0.11, depthWrite: false });
  for (let i = 0; i < 10; i++) {
    const { idx, lateral } = aroundLoop(ROAD_HALF + 8, ROAD_HALF + 24);
    const p = track.posAt(idx, lateral);
    const sp = new THREE.Sprite(mistMat); sp.scale.set(22 + rand() * 18, 6 + rand() * 4, 1); sp.position.set(p.x, 2.2 + rand() * 2.5, p.z); world.add(sp);
    mists.push({ sp, x: p.x, baseY: sp.position.y, ph: rand() * TAU });
  }
  // pond mist
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Sprite(mistMat); sp.scale.set(30, 5, 1); sp.position.set(POND.x + (rand() - 0.5) * 24, 1.0 + rand(), POND.z + (rand() - 0.5) * 24); world.add(sp);
    mists.push({ sp, x: sp.position.x, baseY: sp.position.y, ph: rand() * TAU });
  }

  // Light shafts cutting through the canopy
  {
    const shaftMat = new THREE.MeshBasicMaterial({ color: '#ffe7ae', transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const shaftSpots = [[0.04, 1, 30], [0.22, -1, 36], [0.47, 1, 34], [0.66, -1, 36], [0.86, 1, 34]];
    for (const [f, side, h] of shaftSpots) {
      const idx = Math.round(f * track.N);
      const p = track.posAt(idx, side * (ROAD_HALF + 3));
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(8, h), shaftMat);
      shaft.position.set(p.x, h / 2, p.z); shaft.rotation.set(0.3, yawAt(idx) + 0.5, -0.28);
      world.add(shaft);
    }
  }

  const shadowFocus = new THREE.Vector3();
  let time = 0;

  return {
    world, sun, hemi, fireflies, waterMat, startLights,
    /**
     * @param {number} dt
     * @param {number} elapsed
     * @param {THREE.Vector3} focus  point around which shadows should be rendered
     */
    update(dt, elapsed, focus) {
      time = elapsed;
      if (focus) {
        shadowFocus.copy(focus);
        sun.target.position.copy(shadowFocus);
        sun.position.copy(shadowFocus).addScaledVector(sunDir, 85);
        sun.target.updateMatrixWorld();
      }
      // water ripple
      if (waterMat && waterMat.normalMap) {
        waterMat.normalMap.offset.set(elapsed * 0.018, elapsed * 0.011);
      }
      // fireflies drift
      const arr = ffGeo.attributes.position.array;
      for (let i = 0; i < fireflyCount; i++) {
        const ph = ffPhase[i], k = i * 3;
        arr[k] = ffBase[k] + Math.sin(elapsed * 0.5 + ph) * 1.1;
        arr[k + 1] = ffBase[k + 1] + Math.sin(elapsed * 0.9 + ph * 1.7) * 0.45;
        arr[k + 2] = ffBase[k + 2] + Math.cos(elapsed * 0.43 + ph * 0.8) * 1.1;
      }
      ffGeo.attributes.position.needsUpdate = true;
      fireflies.material.opacity = 0.65 + Math.sin(elapsed * 1.6) * 0.15;
      // torches flicker
      for (const f of flames) {
        const s = 0.88 + Math.sin(elapsed * 11 + f.phase) * 0.1 + Math.sin(elapsed * 23 + f.phase * 2.1) * 0.05;
        f.flame.scale.set(s, 0.9 + Math.sin(elapsed * 14 + f.phase) * 0.16, s);
        f.core.scale.set(s * 0.9, 0.85 + Math.sin(elapsed * 17 + f.phase) * 0.2, s * 0.9);
        f.glow.material.opacity = 0.72 + Math.sin(elapsed * 9 + f.phase) * 0.1;
      }
      // mist
      for (const m of mists) {
        m.sp.position.x = m.x + Math.sin(elapsed * 0.12 + m.ph) * 3.0;
        m.sp.position.y = m.baseY + Math.sin(elapsed * 0.3 + m.ph) * 0.35;
      }
    },
  };
}
