import * as THREE from '../vendor/three.module.js';
import { buildHero } from './characters.js';
import { buildCar } from './cars.js';
import { buildExtra } from './extras.js';
import { mergeColored, M, rng, leafGeometry, TAU, clamp } from './utils.js';
import { glowTexture, groundTextures } from './textures.js';
import { std, ell, cyl } from './mat.js';

const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

export class Showcase {
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.kind = 'hero'; this.id = 'ron';
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#05120d');
    this.scene.fog = new THREE.FogExp2('#071b14', 0.03);
    this.camera = new THREE.PerspectiveCamera(31, 1, 0.1, 160);
    this.camera.position.set(0, 2.1, 9.4);
    this.target = new THREE.Vector3(0, 1.2, 0);
    this.shift = 0.105;
    this.width = 1; this.height = 1;

    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.pedestal = new THREE.Group();
    this.scene.add(this.pedestal);
    this.activeGroup = new THREE.Group();
    this.scene.add(this.activeGroup);

    this._buildLights();
    this._buildStage();

    this.rt = new THREE.WebGLRenderTarget(480, 300, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType });
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.thumbCam = new THREE.PerspectiveCamera(30, 480 / 300, 0.1, 100);
    this.current = null;
    this.baseScale = 1; this.spin = 0.32; this.rotY = 0; this.reveal = 1;
    this.modelData = {};
  }

  _buildLights() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xa9e8d4, 0x162814, 1.15));
    const key = new THREE.DirectionalLight(0xfff0d0, 3.6);
    key.position.set(4.5, 8.5, 6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5; key.shadow.camera.right = 5;
    key.shadow.camera.top = 6; key.shadow.camera.bottom = -2;
    key.shadow.camera.near = 1; key.shadow.camera.far = 25;
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.025;
    key.target.position.set(0, 1, 0);
    s.add(key); s.add(key.target);
    const rim = new THREE.DirectionalLight(0x73ffae, 2.6);
    rim.position.set(-6, 4.5, -5); rim.target.position.set(0, 1.3, 0);
    s.add(rim); s.add(rim.target);
    const fill = new THREE.PointLight(0xffb85c, 28, 18, 2);
    fill.position.set(-3.2, 1.2, 3.5); s.add(fill);
    const rim2 = new THREE.PointLight(0x9d6bff, 22, 16, 2);
    rim2.position.set(3.5, 2.2, -3); s.add(rim2);
  }

  _buildStage() {
    const ped = this.pedestal;
    const stone = std('#18251f', { roughness: 0.42, metalness: 0.35 });
    const stoneDark = std('#0c1512', { roughness: 0.55, metalness: 0.3 });
    ped.add(cyl(3.15, 3.35, 0.3, stoneDark, 0, -0.16, 0, 0, 0, 0, 64));
    ped.add(cyl(2.86, 3.0, 0.14, stone, 0, -0.07, 0, 0, 0, 0, 64));
    // glowing rings
    const lime = new THREE.MeshBasicMaterial({ color: 0xd8ff5f });
    const gold = std('#e7b84c', { metalness: 0.9, roughness: 0.25 });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.026, 8, 96), lime); ring1.rotation.x = Math.PI / 2; ring1.position.y = 0.012; ped.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.82, 0.035, 8, 96), gold); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.012; ped.add(ring2);
    const ring3 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.014, 6, 96), std('#7ea36b', { metalness: 0.7, roughness: 0.4 })); ring3.rotation.x = Math.PI / 2; ring3.position.y = 0.012; ped.add(ring3);
    // radial inlays
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.012, 0.035), std('#3b5545', { metalness: 0.5, roughness: 0.4 }));
      spoke.position.set(Math.sin(a) * 2.0, 0.008, Math.cos(a) * 2.0); spoke.rotation.y = a; ped.add(spoke);
    }

    // ground disc
    const gt = groundTextures();
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), std('#ffffff', { map: gt.map, roughness: 0.95 }));
    gt.map.repeat.set(8, 8);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.34; ground.receiveShadow = true;
    ped.add(ground);

    // some rocks and ferns around stage
    const env = this.envGroup;
    const rand = rng(991);
    // background leaf fans (instanced)
    const leafGeo = leafGeometry(1, 0.34, 0.28);
    const leafMat = std('#ffffff', { vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
    const items = [];
    // giant leaves framing the scene
    const leafCols = ['#1c5b39', '#267045', '#1a4a35', '#318454', '#225f3a', '#3c9158'];
    for (let i = 0; i < 46; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (4.2 + rand() * 7.5);
      const z = -3.5 - rand() * 7;
      const y = 0.2 + rand() * 5.5;
      const s = 1.5 + rand() * 2.2;
      // orient fan leaves upward/outward
      const m = M(x, y, z, -0.8 - rand() * 0.7, (side > 0 ? -1 : 1) * (0.35 + rand() * 0.8), (side > 0 ? -1 : 1) * (0.2 + rand() * 0.6), s, s, s);
      items.push({ geo: leafGeo, color: leafCols[(rand() * leafCols.length) | 0], matrix: m });
    }
    // low ferns in front/sides
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (3.9 + rand() * 3.2);
      const z = -1.2 + rand() * 1.2 - rand() * 2;
      const s = 0.7 + rand() * 0.8;
      for (let k = 0; k < 4; k++) items.push({ geo: leafGeo, color: leafCols[(rand() * leafCols.length) | 0], matrix: M(x, 0.0, z, -0.2 - rand() * 0.3, k * 1.57 + rand(), 0.28, s, s, s) });
    }
    const foliage = new THREE.Mesh(mergeColored(items), leafMat);
    foliage.castShadow = false; foliage.receiveShadow = false; env.add(foliage);
    // dark trunks in distance
    const trunkMat = std('#1b2a1e', { roughness: 0.95 });
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1;
      const trunk = cyl(0.35 + rand() * 0.25, 0.5 + rand() * 0.25, 14, trunkMat, side * (5.5 + rand() * 5), 5, -8 - rand() * 5, 0, 0, (rand() - 0.5) * 0.15, 10);
      env.add(trunk);
    }
    // mist planes / light shafts
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z, w, h, rz] of [[-3.2, -5, 2.4, 18, -0.28], [2.8, -6, 1.8, 16, 0.22], [0.4, -7, 2.8, 20, -0.08]]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shaftMat);
      shaft.position.set(x, 6.5, z); shaft.rotation.z = rz; env.add(shaft);
    }
    // fireflies
    const n = 90;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (rand() - 0.5) * 20; pos[i * 3 + 1] = 0.3 + rand() * 7; pos[i * 3 + 2] = -8 + rand() * 12; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ size: 0.28, map: glowTexture('220,255,150'), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xd9ff8a });
    this.fireflies = new THREE.Points(pg, pm); env.add(this.fireflies);
    // soft backdrop haze plane
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(46, 22), new THREE.ShaderMaterial({
      transparent: false, depthWrite: false, depthTest: false,
      uniforms: { top: { value: new THREE.Color('#03100c') }, bottom: { value: new THREE.Color('#0b3326') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy*2.0, 0.9999, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec2 vUv; void main(){ float m=smoothstep(0.0,0.9,vUv.y); vec3 c=mix(bottom, top, m); float glow=exp(-pow((vUv.x-0.5)*2.2,2.0))*exp(-pow((vUv.y-0.52)*3.2,2.0))*0.22; c+=vec3(0.18,0.42,0.3)*glow; gl_FragColor=vec4(c,1.0); }',
    }));
    haze.renderOrder = -10; this.scene.add(haze); this.haze = haze;
  }

  _createModel(kind, id) {
    if (kind === 'hero') return buildHero(id);
    if (kind === 'car') return buildCar(id, { decor: true });
    if (kind === 'extra') return buildExtra(id);
    return new THREE.Group();
  }

  _pose(kind, id) {
    if (kind === 'hero') return { scale: 1.0, y: 0.02, cam: [0, 2.15, 9.0], target: [0, 1.22, 0], shift: 0.105, spin: 0.28, fov: 31 };
    if (kind === 'car' && id === 'arat') return { scale: 1.0, y: 0.02, cam: [4.7, 3.45, 9.7], target: [0, 1.02, 0], shift: 0.105, spin: 0.24, fov: 31 };
    if (kind === 'car') return { scale: 1.0, y: 0.02, cam: [3.9, 2.7, 7.9], target: [0, 0.72, 0], shift: 0.108, spin: 0.26, fov: 31 };
    return { scale: 1.0, y: 0.03, cam: [2.5, 2.1, 7.2], target: [0, 1.02, 0], shift: 0.105, spin: 0.45, fov: 31 };
  }

  _fitCamera() {
    const pose = this._pose(this.kind, this.id);
    const aspect = this.width / Math.max(1, this.height);
    // Portrait screens have a much narrower horizontal FOV; pull the camera back
    // so spinning models (especially long cars) never leave the frame.
    const narrow = Math.max(0, 1 - aspect);
    const fit = narrow > 0 ? (this.kind === 'car' ? 1 + narrow * 1.75 : 1 + narrow * 0.5) : 1;
    const [tx, ty, tz] = pose.target;
    this.camera.fov = pose.fov;
    this.camera.aspect = aspect;
    this.camera.position.set(
      tx + (pose.cam[0] - tx) * fit,
      ty + (pose.cam[1] - ty) * fit,
      tz + (pose.cam[2] - tz) * fit,
    );
    this.target.set(tx, ty, tz);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
  }

  show(kind, id, immediate = false) {
    const key = kind + ':' + id;
    if (this.current === key && !immediate) return;
    this.kind = kind; this.id = id; this.current = key;
    if (this.liveModel) { this.activeGroup.remove(this.liveModel); disposeTree(this.liveModel); }
    const pose = this._pose(kind, id);
    const model = this._createModel(kind, id);
    model.position.y = pose.y;
    this.liveModel = model;
    this.activeGroup.add(model);
    this.baseScale = pose.scale;
    this.spin = pose.spin;
    this.rotY = 0.25;
    this.reveal = immediate ? 1 : 0;
    this._fitCamera();
    this.shift = pose.shift;
    this.activeGroup.rotation.y = this.rotY;
    this._applyReveal();
  }

  _applyReveal() {
    if (!this.liveModel) return;
    const t = clamp(this.reveal, 0, 1);
    const e = easeOutCubic(t);
    const s = this.baseScale * (0.82 + 0.18 * e);
    this.liveModel.scale.setScalar(s);
    this.liveModel.position.y = this._pose(this.kind, this.id).y + (1 - e) * -0.12;
  }

  resize(w, h, mobile) {
    this.width = w; this.height = h;
    this.mobile = mobile;
    if (this.current) this._fitCamera();
    else { this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix(); }
  }

  update(dt, elapsed) {
    if (!this.liveModel) return;
    this.rotY += dt * this.spin;
    this.activeGroup.rotation.y = this.rotY;
    if (this.reveal < 1) { this.reveal = Math.min(1, this.reveal + dt * 2.6); this._applyReveal(); }
    if (this.fireflies) this.fireflies.rotation.y = Math.sin(elapsed * 0.08) * 0.05;
  }

  render() {
    const r = this.renderer;
    const w = r.domElement.width, h = r.domElement.height;
    const cam = this.camera;
    cam.aspect = this.width / this.height;
    // shift render up to leave room for the bottom panel
    const shiftPx = Math.round(this.height * (this.shift || 0.1));
    cam.setViewOffset(this.width, this.height, 0, shiftPx, this.width, this.height);
    cam.updateProjectionMatrix();
    r.setRenderTarget(null);
    r.render(this.scene, cam);
    cam.clearViewOffset();
    cam.aspect = this.width / this.height;
    cam.updateProjectionMatrix();
  }

  /** Render transparent PNG data-URL thumbnails for cards. */
  makeThumbnail(kind, id) {
    const r = this.renderer;
    const cam = this.thumbCam;
    const pose = this._pose(kind, id);
    const model = this._createModel(kind, id);
    model.position.y = pose.y;
    model.rotation.y = kind === 'car' ? -0.62 : (kind === 'hero' ? 0.32 : 0.35);
    // thumbnail-specific zoom
    if (kind === 'hero') { cam.position.set(2.0, 2.25, 7.4); cam.lookAt(0, 1.24, 0); }
    else if (kind === 'car' && id === 'arat') { cam.position.set(5.4, 3.6, 8.0); cam.lookAt(0, 1.04, 0); }
    else if (kind === 'car') { cam.position.set(4.4, 2.75, 6.2); cam.lookAt(0, 0.72, 0); }
    else { cam.position.set(2.2, 1.95, 6.3); cam.lookAt(0, 1.02, 0); }
    cam.aspect = 480 / 300; cam.updateProjectionMatrix(); cam.clearViewOffset();
    // stage hidden, background transparent
    const prevBg = this.scene.background, prevFog = this.scene.fog;
    const envVis = this.envGroup.visible, pedVis = this.pedestal.visible, actVis = this.activeGroup.visible;
    const hazeVis = this.haze.visible;
    this.scene.background = null; this.scene.fog = null;
    this.envGroup.visible = false; this.pedestal.visible = false; this.activeGroup.visible = false; this.haze.visible = false;
    this.scene.add(model);
    const prevColor = new THREE.Color(); r.getClearColor(prevColor); const prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, cam);
    const w = 480, h = 300;
    const buf = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(this.rt, 0, 0, w, h, buf);
    r.setRenderTarget(null);
    r.setClearColor(prevColor, prevAlpha);
    this.scene.remove(model); disposeTree(model);
    this.scene.background = prevBg; this.scene.fog = prevFog;
    this.envGroup.visible = envVis; this.pedestal.visible = pedVis; this.activeGroup.visible = actVis; this.haze.visible = hazeVis;
    // flip Y into canvas
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w * 4, dst = y * w * 4;
      img.data.set(buf.subarray(src, src + w * 4), dst);
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }
}

export function disposeTree(obj) {
  obj.traverse(o => {
    if (o.isMesh) {
      if (o.geometry) o.geometry.dispose();
      // materials are per-model except shared textures; avoid disposing cached textures
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && !m.userData.keep) m.dispose();
      }
    }
  });
}
