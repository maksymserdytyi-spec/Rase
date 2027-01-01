import * as THREE from '../vendor/three.module.js';
import { Track, ROAD_HALF, SHOULDER } from './track.js';
import { buildRaceWorld } from './world.js';
import { buildCar } from './cars.js';
import { HEROES, CARS, EXTRAS, RIVALS, TOTAL_LAPS } from './data.js';
import { clamp, damp, angleDiff, TAU } from './utils.js';
import { glowTexture } from './textures.js';

const ZERO_INPUT = Object.freeze({ throttle: 0, brake: 0, steer: 0, nitro: false });
const GRID_SLOTS = [
  { idxOff: 9.0, lat: -2.55 }, { idxOff: 9.0, lat: 2.55 },
  { idxOff: 16.0, lat: -2.55 }, { idxOff: 16.0, lat: 2.55 },
  { idxOff: 23.0, lat: -2.55 }, { idxOff: 23.0, lat: 2.55 },
];

export class Race {
  constructor() {
    this.scene = new THREE.Scene();
    this.track = new Track();
    this.world = buildRaceWorld(this.scene, this.track);
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.15, 900);
    this.cars = [];
    this.player = null;
    this.phase = 'idle';
    this.paused = false;
    this.raceTime = 0;
    this.cdRemaining = 0;
    this.cdShown = 0;
    this.elapsed = 0;
    this.width = 1280; this.height = 720;

    this.camPos = new THREE.Vector3(0, 5, -10);
    this.camLook = new THREE.Vector3();
    this.camSnap = true;
    this.collisionShake = 0;
    this.collisionCooldown = 0;
    this._towerClock = 0;
    this._dustClock = 0;
    this.nitroDenyClock = 0;
    this._lastTower = [];
    this._tmpTarget = new THREE.Vector3();
    this._particles = [];

    // Reusable inputs for AI
    this._aiIn = { throttle: 0, brake: 0, steer: 0, nitro: false };

    // Dust / smoke sprites
    const dustTex = glowTexture('210,176,126');
    this.dustGroup = new THREE.Group();
    this.scene.add(this.dustGroup);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({ map: dustTex, color: '#c9ad83', transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat); sp.visible = false; sp.scale.setScalar(1);
      this.dustGroup.add(sp);
      this._particles.push({ sp, life: 0, maxLife: 1, vel: new THREE.Vector3(), size: 1.4 });
    }

    // Callbacks wired by main.js
    this.onCountdown = null;
    this.onLap = null;
    this.onFinish = null;
    this.onHud = null;
    this.onCrash = null;
    this.onNitroStart = null;

    this._setLights(0, false);
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------
  // Setup / teardown
  // ------------------------------------------------------------------
  _clearCars() {
    for (const c of this.cars) {
      this.scene.remove(c.root);
      c.root.traverse(o => {
        if (o.isMesh) {
          if (o.geometry) o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (m && !m.userData.keep) m.dispose();
        }
      });
    }
    this.cars = []; this.player = null;
  }

  _playerSpec(hero, car, extra) {
    const baseTop = car.topSpeed / 3.6;
    const hm = hero.mods || {}, em = extra.mods || {};
    // Every extra only overrides a subset of the modifiers, so default each one to neutral.
    const speed = (hm.speed ?? 1) * (em.speed ?? 1);
    const accelMod = (hm.accel ?? 1) * (em.accel ?? 1);
    const turnMod = (hm.turn ?? 1) * (em.turn ?? 1);
    return {
      baseTop,
      maxTop: baseTop * speed,
      accel: 6.9 * accelMod,
      turn: 2.05 * turnMod,
      mass: (hm.mass ?? 1) * (em.mass ?? 1),
      bumpLoss: hm.bumpLoss ?? 1,
      nitroCap: em.nitroCap ?? 1,
      nitroPower: em.nitroPower ?? 1,
      nitroRegen: em.nitroRegen ?? 1,
      offroad: em.offroad ?? 1,
      lane: 0,
    };
  }

  _botSpec(car, rival) {
    const baseTop = car.topSpeed / 3.6;
    return {
      baseTop,
      maxTop: baseTop * rival.pace,
      accel: 6.4 * (0.9 + 0.1 * rival.pace),
      turn: 2.02 * (0.86 + 0.16 * rival.corner),
      mass: car.id === 'lili' ? 1.06 : 0.94,
      bumpLoss: 0.95,
      nitroCap: 1, nitroPower: 0.82, nitroRegen: 1, offroad: 1.05,
      lane: rival.lane,
    };
  }

  start(loadout) {
    this._clearCars();
    const { heroId, carId, extraId } = loadout;
    const hero = HEROES.find(h => h.id === heroId) || HEROES[0];
    const carDef = CARS.find(c => c.id === carId) || CARS[0];
    const extra = EXTRAS.find(e => e.id === extraId) || EXTRAS[0];

    const player = this._createCar({
      name: hero.name, team: hero.role, carId: carDef.id, driver: hero.id, number: carDef.id === 'red' ? 73 : undefined,
      isPlayer: true, spec: this._playerSpec(hero, carDef, extra), color: '#d8ff5f', aura: extra.aura, extraId,
    });
    this.cars.push(player); this.player = player;

    RIVALS.forEach((r, i) => {
      const def = CARS.find(c => c.id === r.car) || CARS[0];
      const bot = this._createCar({
        name: r.name, team: r.team, carId: r.car, driver: r.driver, number: r.number, palette: r.palette,
        isPlayer: false, spec: this._botSpec(def, r), color: r.color, aura: null, extraId: null,
      });
      this.cars.push(bot);
    });

    // Player starts at the back of the grid (slot 5); rivals fill the other five.
    const bots = this.cars.filter(c => !c.isPlayer);
    const order = [bots[0], bots[1], bots[2], bots[3], bots[4], player];
    order.forEach((car, slot) => this._placeOnGrid(car, slot));

    this.phase = 'countdown';
    this.paused = false;
    this.cdRemaining = 3.0;
    this.cdShown = 3;
    this.raceTime = 0;
    this.finishOrder = 0;
    this.result = null;
    this.camSnap = true;
    this.collisionShake = 0;
    this._greenLights = false;
    this._towerClock = 0;
    this._dustClock = 0;
    for (const p of this._particles) { p.life = 0; p.sp.visible = false; p.sp.material.opacity = 0; }
    this._computeStandings();
    this._setLights(1, false);
    this.onCountdown?.('3', 3);
    this.world.update(0, this.elapsed, player.pos);
  }

  _createCar({ name, team, carId, driver, number, palette, isPlayer, spec, color, aura, extraId }) {
    const root = new THREE.Group();
    const model = buildCar(carId, { number, palette, driver, decor: true });
    model.traverse(o => {
      if (o.isMesh) { o.castShadow = isPlayer; o.receiveShadow = false; }
    });
    root.add(model);
    const ud = model.userData || {};
    const wheels = (ud.wheels || []).map(w => { w.userData._roll = 0; return w; });
    const frontWheels = ud.frontWheels || [];
    const rearWheels = ud.rearWheels || [];
    const brakeLights = ud.brakeLights || [];

    // Extra aura ring under the player's car
    let auraMesh = null;
    if (aura) {
      auraMesh = new THREE.Mesh(
        new THREE.RingGeometry(1.12, 1.5, 40),
        new THREE.MeshBasicMaterial({ color: aura, transparent: true, opacity: 0.45, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      auraMesh.rotation.x = -Math.PI / 2; auraMesh.position.y = 0.035; root.add(auraMesh);
    }

    // Nitro flames out of the exhausts
    const flames = [];
    const flameMat = new THREE.MeshBasicMaterial({ color: isPlayer ? '#7ce8ff' : '#ffb347', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameGeo = new THREE.ConeGeometry(0.13, 1.05, 8);
    for (const ex of (ud.exhaust || [])) {
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.set(ex.x, ex.y, ex.z - 0.48); f.rotation.x = -Math.PI / 2; f.visible = false;
      model.add(f); flames.push(f);
    }

    this.scene.add(root);
    const phase = Math.random() * TAU;
    return {
      name, team, carId, isPlayer, color, extraId,
      root, model, wheels, frontWheels, rearWheels, brakeLights, flames, auraMesh, flameMat,
      spec, phase,
      pos: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0,
      hint: 0, idx: 0, exact: 0, prevIdx: 0, lateral: 0, offroad: 0,
      lap: 0, lapStart: 0, bestLap: Infinity, finished: false, finishTime: 0, placeLive: 1,
      nitroLevel: 1, nitroActive: false, lastNitro: -99, stuck: 0, wheelRoll: 0,
      roll: 0, pitch: 0, bob: 0, hitFlash: 0, input: ZERO_INPUT,
    };
  }

  _placeOnGrid(car, slot) {
    const g = GRID_SLOTS[slot];
    const idx = ((g.idxOff % this.track.N) + this.track.N) % this.track.N;
    this.track.posAt(idx, g.lat, 0, car.pos);
    car.yaw = this.track.yawAt(idx);
    car.speed = 0; car.steer = 0;
    car.hint = Math.round(idx); car.idx = Math.round(idx); car.exact = idx; car.prevIdx = Math.round(idx);
    car.lateral = g.lat; car.offroad = 0;
    car.lap = 0; car.lapStart = 0; car.bestLap = Infinity; car.finished = false; car.finishTime = 0;
    car.nitroLevel = 1; car.nitroActive = false; car.lastNitro = -99; car.stuck = 0;
    car.gridSlot = slot;
    car.root.position.set(car.pos.x, 0.085, car.pos.z);
    car.root.rotation.y = car.yaw;
    car.model.rotation.set(0, 0, 0);
  }

  _setLights(lit, go) {
    this.world.startLights.forEach((l, i) => {
      if (go) {
        l.mat.color.set('#45ff90'); l.mat.emissive.set('#2dff74'); l.mat.emissiveIntensity = 2.6;
      } else if (i < lit) {
        l.mat.color.set('#ff3b25'); l.mat.emissive.set('#ff2a1a'); l.mat.emissiveIntensity = 2.6;
      } else {
        l.mat.color.set('#3a1410'); l.mat.emissive.set('#ff2a1a'); l.mat.emissiveIntensity = 0.2;
      }
    });
  }

  // ------------------------------------------------------------------
  // Public controls
  // ------------------------------------------------------------------
  setPaused(p) {
    this.paused = !!p;
  }

  respawnPlayer() {
    if (!this.player || this.phase !== 'racing') return;
    this._recoverCar(this.player);
    this.onCrash?.('respawn');
  }

  // ------------------------------------------------------------------
  // Physics
  // ------------------------------------------------------------------
  _recoverCar(car) {
    const idx = car.hint;
    this.track.posAt(idx, 0, 0, car.pos);
    car.yaw = this.track.yawAt(idx);
    car.speed = 0; car.steer = 0; car.offroad = 0; car.stuck = 0;
    car.exact = idx; car.prevIdx = idx; car.lateral = 0;
    car.nitroActive = false;
    car.root.position.set(car.pos.x, 0.085, car.pos.z);
    car.root.rotation.y = car.yaw;
  }

  _stepCar(car, input, dt) {
    const spec = car.spec;
    const N = this.track.N;

    // --- steering
    const steerTarget = clamp(input.steer, -1, 1);
    car.steer = damp(car.steer, steerTarget, steerTarget === 0 ? 9 : 7.5, dt);

    // --- nitro
    const wasNitro = car.nitroActive;
    const wantNitro = !!input.nitro && input.throttle > 0.1 && car.nitroLevel > 0.015 && car.speed > 2.2 && !car.finished;
    if (wantNitro) {
      car.nitroActive = true;
      car.nitroLevel = Math.max(0, car.nitroLevel - dt / (3.15 * spec.nitroCap));
      if (!wasNitro) { this.onNitroStart?.(car); }
    } else {
      car.nitroActive = false;
      car.nitroLevel = Math.min(1, car.nitroLevel + dt * 0.052 * spec.nitroRegen);
    }

    // --- longitudinal forces
    let maxV = spec.maxTop;
    let accel = spec.accel;
    if (car.nitroActive) { maxV *= 1 + 0.22 * spec.nitroPower; accel *= 1.72; }
    maxV *= 1 - car.offroad * 0.46 * spec.offroad;

    let sp = car.speed;
    if (input.throttle > 0.01) {
      if (sp < 0) sp += 18 * dt;
      else sp += accel * input.throttle * Math.max(0.08, 1 - 0.56 * clamp(sp / maxV, 0, 1.2)) * dt;
    } else {
      sp -= (1.35 + Math.abs(sp) * 0.11) * dt * Math.sign(sp || 1);
    }
    if (input.brake > 0.01) {
      if (sp > 0.35) sp -= 23 * input.brake * dt;
      else if (input.throttle < 0.05 && !car.isBot) sp = Math.max(-6.2, sp - 6.8 * input.brake * dt);
      else if (sp > 0) sp = Math.max(0, sp - 23 * dt);
    }
    // offroad rolling resistance
    if (car.offroad > 0.01) sp -= sp * car.offroad * 0.42 * spec.offroad * dt;
    if (sp > maxV) sp = Math.max(maxV, sp - (7.5 + car.offroad * 10) * dt);
    sp = clamp(sp, -6.5, maxV + 5);

    // --- turning (arcade car-like, speed sensitive)
    const speedFactor = clamp(Math.abs(sp) / 4.2, 0, 1);
    const highSpeed = 1 - 0.44 * clamp(Math.abs(sp) / spec.baseTop, 0, 1.35);
    let turn = spec.turn * Math.max(0.42, highSpeed);
    if (car.offroad > 0.05) turn *= 1 - car.offroad * 0.2 * spec.offroad;
    car.yaw += car.steer * turn * speedFactor * dt * (sp >= 0 ? 1 : -1);
    car.speed = sp;

    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    car.pos.x += fx * sp * dt;
    car.pos.z += fz * sp * dt;

    // --- project onto track
    const prevIdx = car.prevIdx;
    const pr = this.track.project(car.pos.x, car.pos.z, car.hint, 64);
    car.hint = pr.idx; car.idx = pr.idx; car.exact = pr.exact; car.lateral = pr.lateral;
    const absLat = Math.abs(pr.lateral);
    car.offroad = clamp((absLat - (ROAD_HALF + 0.55)) / 2.8, 0, 1);

    // --- soft jungle wall: deep foliage pushes the car back toward the road
    const softLimit = ROAD_HALF + SHOULDER + 1.2;
    if (absLat > softLimit) {
      const right = this.track.right[pr.idx];
      const sign = Math.sign(pr.lateral);
      const over = absLat - softLimit;
      const push = over * Math.min(1, dt * 12);
      car.pos.x -= right.x * sign * push;
      car.pos.z -= right.y * sign * push;
      car.speed *= Math.exp(-3.4 * dt);
      if (over > 3.2) this._recoverCar(car);
    }

    // --- lap / checkpoint logic
    if (!car.finished) {
      const crossedForward = prevIdx > N * 0.82 && pr.idx < N * 0.18 && car.speed > 0.2;
      const crossedBackward = prevIdx < N * 0.18 && pr.idx > N * 0.82 && car.speed < -0.2;
      if (crossedForward) {
        car.lap += 1;
        const lapTime = this.raceTime - car.lapStart;
        if (lapTime > 2) car.bestLap = Math.min(car.bestLap, lapTime);
        car.lapStart = this.raceTime;
        if (car.lap >= TOTAL_LAPS) this._finishCar(car);
        else if (car.isPlayer) this.onLap?.({ lap: car.lap, lapTime, bestLap: car.bestLap });
      } else if (crossedBackward) {
        car.lap = Math.max(0, car.lap - 1);
      }
    }
    car.prevIdx = pr.idx;

    // --- visual pose
    car.root.position.set(car.pos.x, 0.085, car.pos.z);
    car.root.rotation.y = car.yaw;
    car.wheelRoll += sp * dt / 0.35;
    for (const w of rearWheels(car)) w.rotation.x = car.wheelRoll;
    for (const w of (car.frontWheels || [])) { w.rotation.y = car.steer * 0.44; w.rotation.x = car.wheelRoll; }
    const speedN = clamp(Math.abs(sp) / spec.baseTop, 0, 1.35);
    car.roll = damp(car.roll, -car.steer * speedN * 0.085, 8, dt);
    car.pitch = damp(car.pitch, clamp(input.brake * 0.036 - input.throttle * 0.02, -0.03, 0.045), 7, dt);
    const bounce = car.offroad * speedN * Math.sin(this.raceTime * 27 + car.phase) * 0.032;
    car.model.rotation.z = car.roll;
    car.model.rotation.x = car.pitch + bounce * 0.6;
    car.model.position.y = bounce;
    car.model.position.x = car.offroad * speedN * Math.sin(this.raceTime * 19 + car.phase * 1.7) * 0.015;

    // --- lights, flames, aura
    const braking = input.brake > 0.2 && sp > 0.5;
    for (const m of car.brakeLights) m.emissiveIntensity = braking ? 2.7 : 0.75;
    for (const f of car.flames) {
      f.visible = car.nitroActive;
      if (car.nitroActive) { const k = 0.85 + Math.sin(this.elapsed * 42 + car.phase) * 0.2; f.scale.set(k, 0.9 + Math.sin(this.elapsed * 31 + car.phase) * 0.25, k); }
    }
    if (car.flameMat) car.flameMat.opacity = 0.75 + Math.sin(this.elapsed * 36 + car.phase) * 0.2;
    if (car.auraMesh) {
      car.auraMesh.material.opacity = 0.32 + Math.sin(this.elapsed * 3 + car.phase) * 0.1 + (car.nitroActive ? 0.25 : 0);
      car.auraMesh.rotation.z = this.elapsed * 0.6;
      car.auraMesh.scale.setScalar(1 + Math.sin(this.elapsed * 2.5) * 0.03);
    }

    // --- self recovery for bots
    if (!car.isPlayer && this.phase !== 'countdown') {
      if (Math.abs(sp) < 1.2) car.stuck += dt; else car.stuck = Math.max(0, car.stuck - dt * 2);
      if (car.stuck > 1.7 || absLat > softLimit + 2.6) this._recoverCar(car);
    }
  }

  _aiInput(car, dt) {
    const t = this.track, N = t.N;
    const inp = this._aiIn;
    const speed = Math.max(0, car.speed);
    const lookDist = 8.2 + speed * 0.56;
    const lookIdx = car.exact + lookDist / t.step;
    const c1 = t.curvatureAt(car.exact + 4 / t.step);
    const c2 = t.curvatureAt(car.exact + 4 / t.step + 11);
    const curvAhead = c1 * 0.62 + c2 * 0.38;
    const cut = clamp(-curvAhead * 17, -2.0, 2.0);
    const wobble = this.phase === 'countdown' ? 0 : Math.sin(this.raceTime * 0.32 + car.phase) * 0.45;
    const lane = clamp(car.spec.lane + cut + wobble, -ROAD_HALF + 1.35, ROAD_HALF - 1.35);
    t.posAt(lookIdx, lane, 0, this._tmpTarget);
    const dx = this._tmpTarget.x - car.pos.x, dz = this._tmpTarget.z - car.pos.z;
    const desiredYaw = Math.atan2(dx, dz);
    const err = angleDiff(desiredYaw, car.yaw);
    let steer = clamp(err * 2.45, -1, 1);
    // If pushed wide off road, steer firmly back toward the road centre.
    if (car.offroad > 0.1) steer = clamp(steer - Math.sign(car.lateral) * 0.35 * car.offroad, -1, 1);

    // Sharpest corner hint in the next ~15 m
    let hint = 1;
    for (let k = 0; k <= 18; k += 6) hint = Math.min(hint, t.speedHint[(car.idx + k) % N]);
    let targetSpeed = car.spec.maxTop * (0.45 + 0.55 * hint);
    if (car.offroad > 0.1) targetSpeed *= 0.72;
    if (Math.abs(err) > 0.32) targetSpeed *= 0.78;
    if (car.finished) targetSpeed = 5.5;

    let throttle = 0, brake = 0;
    if (car.finished) {
      throttle = car.speed < 5.5 ? 0.35 : 0;
    } else if (this.phase === 'countdown') {
      throttle = 1; // revving on the grid
    } else {
      if (car.speed < targetSpeed) throttle = 1;
      else if (car.speed < targetSpeed * 1.06) throttle = 0.3;
      if (car.speed > targetSpeed * 1.08) brake = clamp((car.speed - targetSpeed * 1.08) / 3 + 0.25, 0, 1);
    }

    let nitro = false;
    if (!car.finished && this.phase === 'racing') {
      const straight = hint > 0.95 && Math.abs(err) < 0.14 && car.offroad < 0.05;
      if (straight && car.nitroLevel > 0.32 && this.raceTime - car.lastNitro > 5.5 + car.gridSlot * 0.7) {
        if (!car.nitroActive) car.lastNitro = this.raceTime;
        nitro = true;
      }
      // If already boosting, hold it until empty or the corner arrives.
      if (car.nitroActive && hint > 0.84 && Math.abs(err) < 0.28 && car.nitroLevel > 0.02) nitro = true;
      if (this.raceTime - car.lastNitro > 8 && car.nitroLevel <= 0.02) car.lastNitro = this.raceTime - 2.4;
    }

    inp.throttle = throttle; inp.brake = brake; inp.steer = steer; inp.nitro = nitro;
    return inp;
  }

  _finishCar(car) {
    if (car.finished) return;
    car.finished = true;
    car.finishTime = this.raceTime;
    car.lap = TOTAL_LAPS;
    if (car.isPlayer) {
      this.phase = 'finished';
      this._finalizeResults();
    }
  }

  _finalizeResults() {
    const t = this.track, N = t.N;
    const totalProg = TOTAL_LAPS * N;
    const rows = this.cars.map(c => {
      const prog = c.lap * N + c.exact;
      const remainDist = Math.max(0, totalProg - prog) * t.step;
      const estSpeed = Math.max(8, Math.abs(c.speed) || c.spec.maxTop * 0.72);
      const time = c.finished ? c.finishTime : this.raceTime + remainDist / (estSpeed * 0.9);
      const lapsDone = Math.max(0.35, prog / N);
      const estBest = Number.isFinite(c.bestLap) ? c.bestLap : time / Math.max(1, Math.ceil(lapsDone));
      return { c, time, bestLap: estBest, projected: !c.finished };
    });
    rows.sort((a, b) => a.time - b.time);
    const fastest = Math.min(...rows.map(r => r.bestLap));
    const playerRow = rows.find(r => r.c.isPlayer);
    const place = rows.indexOf(playerRow) + 1;
    const playerFastest = playerRow.bestLap <= fastest + 1e-6;
    this.result = {
      place,
      rows: rows.map((r, i) => ({
        place: i + 1, name: r.c.name, team: r.c.team, color: r.c.color, isPlayer: r.c.isPlayer,
        time: r.time, gap: r.time - rows[0].time, bestLap: r.bestLap, car: r.c.carId,
      })),
      playerFastest, bestLap: playerRow.bestLap, totalTime: rows[0].time, raceTime: playerRow.time,
      fastestLap: fastest,
    };
    this.onFinish?.(this.result);
  }

  _collide(dt) {
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i], b = cars[j];
        let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        let d = Math.hypot(dx, dz);
        const minD = 2.25;
        if (d >= minD || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, overlap = minD - d;
        const ma = a.spec.mass, mb = b.spec.mass, total = ma + mb;
        a.pos.x -= nx * overlap * (mb / total) * 0.9; a.pos.z -= nz * overlap * (mb / total) * 0.9;
        b.pos.x += nx * overlap * (ma / total) * 0.9; b.pos.z += nz * overlap * (ma / total) * 0.9;
        const afx = Math.sin(a.yaw), afz = Math.cos(a.yaw), bfx = Math.sin(b.yaw), bfz = Math.cos(b.yaw);
        const avx = afx * a.speed, avz = afz * a.speed, bvx = bfx * b.speed, bvz = bfz * b.speed;
        const rel = (bvx - avx) * nx + (bvz - avz) * nz; // negative = approaching
        if (rel < -0.15) {
          const imp = clamp(-rel * 0.42 + 0.25, 0, 2.4);
          const lossA = clamp(0.065 * imp * (mb / total) * (a.spec.bumpLoss ?? 1), 0, 0.24);
          const lossB = clamp(0.065 * imp * (ma / total) * (b.spec.bumpLoss ?? 1), 0, 0.24);
          a.speed *= 1 - lossA; b.speed *= 1 - lossB;
          // nudge yaw away from the impact slightly for a lively feel
          const side = Math.sign((dx * afz - dz * afx)) || 1;
          a.yaw -= side * 0.035 * imp * (mb / total);
          b.yaw -= side * 0.035 * imp * (ma / total);
          if ((a.isPlayer || b.isPlayer) && this.collisionCooldown <= 0) {
            const other = a.isPlayer ? b : a, me = a.isPlayer ? a : b;
            if (!other.finished) {
              this.collisionShake = Math.min(1, this.collisionShake + imp * 0.45);
              this.collisionCooldown = 0.3;
              this.onCrash?.(Math.min(1.25, imp), other.name, me);
              if (me.nitroActive) me.nitroActive = false;
              for (const p of this._particles) {
                if (p.life <= 0) { this._spawnDust((a.pos.x + b.pos.x) / 2, 0.7, (a.pos.z + b.pos.z) / 2, 2.4, 0.45); break; }
              }
            }
          }
        }
      }
    }
  }

  _computeStandings() {
    const N = this.track.N;
    const sorted = this.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return (b.lap * N + b.exact) - (a.lap * N + a.exact);
    });
    sorted.forEach((c, i) => { c.placeLive = i + 1; });
    const leader = sorted[0];
    const leadProg = leader.lap * N + leader.exact;
    const tower = sorted.map((c, i) => {
      let gap;
      if (c.finished) gap = 'ФІНІШ';
      else if (i === 0) gap = 'ЛІДЕР';
      else {
        const dp = Math.max(0, leadProg - (c.lap * N + c.exact)) * this.track.step;
        const gs = dp / Math.max(9, Math.abs(c.speed) || 12);
        gap = '+' + gs.toFixed(1) + 'с';
      }
      return { name: c.name, color: c.color, isPlayer: c.isPlayer, gap, pos: i + 1, done: c.finished };
    });
    return { sorted, tower };
  }

  // ------------------------------------------------------------------
  // Particles
  // ------------------------------------------------------------------
  _spawnDust(x, y, z, size = 1.4, life = 0.85) {
    const p = this._particles.find(q => q.life <= 0);
    if (!p) return;
    p.life = life; p.maxLife = life; p.size = size;
    p.sp.position.set(x, y, z);
    p.sp.material.opacity = 0.55;
    p.vel.set((Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 1.4);
    p.sp.scale.setScalar(size * 0.6);
    p.sp.visible = true;
  }

  _updateParticles(dt) {
    for (const p of this._particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sp.visible = false; p.sp.material.opacity = 0; continue; }
      const t = 1 - p.life / p.maxLife;
      p.sp.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(1 - dt * 1.8);
      p.vel.y += dt * 0.4;
      p.sp.scale.setScalar(p.size * (0.7 + t * 1.7));
      p.sp.material.opacity = 0.5 * (1 - t) * (1 - t);
    }
  }

  // ------------------------------------------------------------------
  // Camera
  // ------------------------------------------------------------------
  _updateCamera(dt, input) {
    const p = this.player; if (!p) return;
    const cam = this.camera;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const speedN = clamp(Math.abs(p.speed) / p.spec.baseTop, 0, 1.35);
    const desired = new THREE.Vector3(), look = new THREE.Vector3();

    if (this.phase === 'countdown') {
      // Slow hero orbit that swings behind the car just before GO.
      const total = 3.0;
      const prog = 1 - clamp(this.cdRemaining / total, 0, 1);
      const orbitAngle = p.yaw + Math.PI + 2.0 * (1 - prog) - 0.25 * prog;
      desired.set(p.pos.x + Math.sin(orbitAngle) * 7.9, 2.75 + 0.5 * Math.sin(prog * Math.PI), p.pos.z + Math.cos(orbitAngle) * 7.9);
      look.set(p.pos.x + fx * 0.8, 1.05, p.pos.z + fz * 0.8);
      if (this.camSnap) { this.camPos.copy(desired); this.camLook.copy(look); this.camSnap = false; }
      else {
        this.camPos.x = damp(this.camPos.x, desired.x, 2.8, dt); this.camPos.y = damp(this.camPos.y, desired.y, 2.8, dt); this.camPos.z = damp(this.camPos.z, desired.z, 2.8, dt);
        this.camLook.x = damp(this.camLook.x, look.x, 5, dt); this.camLook.y = damp(this.camLook.y, look.y, 5, dt); this.camLook.z = damp(this.camLook.z, look.z, 5, dt);
      }
    } else if (this.phase === 'finished') {
      const ang = p.yaw + Math.PI + 0.6 + (this.elapsed * 0.32) % TAU;
      desired.set(p.pos.x + Math.sin(ang) * 8.4, 3.3, p.pos.z + Math.cos(ang) * 8.4);
      look.set(p.pos.x, 1.0, p.pos.z);
      this.camPos.x = damp(this.camPos.x, desired.x, 2.2, dt); this.camPos.y = damp(this.camPos.y, desired.y, 2.2, dt); this.camPos.z = damp(this.camPos.z, desired.z, 2.2, dt);
      this.camLook.x = damp(this.camLook.x, look.x, 5, dt); this.camLook.y = damp(this.camLook.y, look.y, 5, dt); this.camLook.z = damp(this.camLook.z, look.z, 5, dt);
    } else {
      const dist = 7.15 + speedN * 1.15 + (p.nitroActive ? 0.75 : 0);
      const height = 2.95 + speedN * 0.25;
      desired.set(p.pos.x - fx * dist, height, p.pos.z - fz * dist);
      look.set(p.pos.x + fx * (5.0 + speedN * 2.2), 1.2, p.pos.z + fz * (5.0 + speedN * 2.2));
      if (this.camSnap) { this.camPos.copy(desired); this.camLook.copy(look); this.camSnap = false; }
      this.camPos.x = damp(this.camPos.x, desired.x, 5.2, dt); this.camPos.y = damp(this.camPos.y, desired.y, 5.2, dt); this.camPos.z = damp(this.camPos.z, desired.z, 5.2, dt);
      this.camLook.x = damp(this.camLook.x, look.x, 8.5, dt); this.camLook.y = damp(this.camLook.y, look.y, 8.5, dt); this.camLook.z = damp(this.camLook.z, look.z, 8.5, dt);
    }

    // collision / offroad shake
    this.collisionShake = Math.max(0, this.collisionShake - dt * 2.6);
    const rumble = this.phase === 'racing' ? (p.offroad * Math.min(1, speedN * 1.6) * 0.075 + (input.nitro ? 0.012 : 0)) : 0;
    const shake = rumble + this.collisionShake * 0.22;
    const sx = shake ? (Math.sin(this.elapsed * 47) + Math.sin(this.elapsed * 71)) * 0.5 * shake : 0;
    const sy = shake ? Math.sin(this.elapsed * 59 + 1.3) * shake : 0;

    cam.position.set(this.camPos.x + sx, Math.max(0.6, this.camPos.y + sy), this.camPos.z);
    cam.lookAt(this.camLook.x + sx * 0.25, this.camLook.y + sy * 0.3, this.camLook.z);

    const targetFov = this.phase === 'racing' ? 57 + speedN * 8 + (p.nitroActive ? 6 : 0) : 54;
    cam.fov = damp(cam.fov, targetFov, 4.5, dt);
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------
  // Frame update
  // ------------------------------------------------------------------
  update(dt, elapsed, input = ZERO_INPUT) {
    this.elapsed = elapsed;
    if (!this.player) return;
    const safeInput = input || ZERO_INPUT;
    const p = this.player;

    if (this.paused) {
      // Keep the scene alive but frozen while the pause modal is up.
      this._updateCamera(0.0001, ZERO_INPUT);
      return;
    }

    if (this.phase === 'countdown') {
      const before = this.cdRemaining;
      this.cdRemaining -= dt;
      const n = Math.ceil(this.cdRemaining - 1e-6);
      if (n !== this.cdShown && n > 0) {
        this.cdShown = n;
        this._setLights(4 - n, false);
        this.onCountdown?.(String(n), n);
      }
      if (this.cdRemaining <= 0) {
        this.cdRemaining = 0;
        this.phase = 'racing';
        this.raceTime = 0;
        this._greenLights = true;
        this._setLights(3, true);
        this.onCountdown?.('GO!', 0);
      }
      // visual idle wobble during countdown
      for (const c of this.cars) {
        const rev = c.isPlayer ? (safeInput.throttle > 0.1 ? 1 : 0.25) : 1;
        c.model.position.y = Math.sin(elapsed * 38 + c.phase) * 0.006 * rev;
        c.root.position.set(c.pos.x, 0.085, c.pos.z);
        c.root.rotation.y = c.yaw;
      }
      const st = this._computeStandings();
      this._lastTower = st.tower;
      this._updateCamera(dt, safeInput);
      this.world.update(dt, elapsed, p.pos);
      this._emitHud(safeInput, false, st.tower);
      return;
    }

    const racing = this.phase === 'racing';
    if (racing) {
      this.raceTime += dt;
      if (this._greenLights && this.raceTime > 1.4) { this._greenLights = false; this._setLights(0, false); }
    }

    // Player input
    if (!p.finished) {
      const inp = {
        throttle: clamp(safeInput.throttle || 0, 0, 1),
        brake: clamp(safeInput.brake || 0, 0, 1),
        steer: clamp(safeInput.steer || 0, -1, 1),
        nitro: !!safeInput.nitro,
      };
      // Nitro pressed with an empty tank → audio deny (rate-limited)
      this.nitroDenyClock = Math.max(0, this.nitroDenyClock - dt);
      if (inp.nitro && p.nitroLevel <= 0.02 && this.nitroDenyClock <= 0) { this.nitroDenyClock = 0.6; this.onCrash?.('nitro-empty'); }
      p.input = inp;
      this._stepCar(p, inp, dt);
    } else {
      // Player coasts after the finish line while the camera orbits
      this._stepCar(p, ZERO_INPUT, dt);
    }

    // Bots (skip physics for finished bots' lap logic but let them coast nicely)
    for (const c of this.cars) {
      if (c.isPlayer) continue;
      const inp = this._aiInput(c, dt);
      if (c.finished) {
        // finished bots cruise to a stop near the line rather than blocking it
        inp.throttle = c.speed < 4.5 ? 0.32 : 0; inp.brake = 0; inp.nitro = false;
      }
      c.input = inp;
      this._stepCar(c, inp, dt);
    }

    this._collide(dt);

    // Dust from the player's rear wheels when off road or power sliding
    this._dustClock -= dt;
    if (this._dustClock <= 0 && !p.finished && Math.abs(p.speed) > 4) {
      const sliding = Math.abs(p.steer) > 0.65 && speedN(p) > 0.55;
      if (p.offroad > 0.2 || sliding) {
        this._dustClock = 0.055;
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
        const side = (Math.random() < 0.5 ? -1 : 1) * 0.82;
        this._spawnDust(p.pos.x - fx * 1.6 + rx * side, 0.35, p.pos.z - fz * 1.6 + rz * side, p.offroad > 0.2 ? 1.7 : 1.15, p.offroad > 0.2 ? 0.95 : 0.6);
      }
    }
    this._updateParticles(dt);

    // Standings & HUD
    this._towerClock -= dt;
    let standings = null;
    if (this._towerClock <= 0) { standings = this._computeStandings(); this._towerClock = 0.16; }
    else {
      // keep live position fresh every frame without rebuilding tower DOM
      const N = this.track.N;
      const ahead = this.cars.filter(c => {
        if (p.finished) return c.finished && c.finishTime < p.finishTime;
        if (c.finished) return true;
        return (c.lap * N + c.exact) > (p.lap * N + p.exact);
      }).length;
      p.placeLive = ahead + 1;
    }
    this._emitHud(safeInput, true, standings?.tower);

    this._updateCamera(dt, safeInput);
    this.world.update(this.paused ? 0 : dt, elapsed, p.pos);
  }

  _emitHud(input, racing, tower) {
    const p = this.player;
    const kmh = Math.round(Math.abs(p.speed) * 3.6);
    const N = this.track.N;
    // if standings weren't recomputed, build lightweight tower from previous order
    if (!tower) tower = this._lastTower || [];
    else this._lastTower = tower;
    const carsMini = this.cars.map(c => ({ x: c.pos.x, z: c.pos.z, isPlayer: c.isPlayer, color: c.color, lap: c.lap, exact: c.exact, finished: c.finished, yaw: c.yaw }));
    this.onHud?.({
      phase: this.phase, racing,
      speed: kmh,
      speedMax: Math.round(p.spec.baseTop * 3.6),
      speedNorm: clamp(Math.abs(p.speed) / p.spec.maxTop, 0, 1.35),
      nitro: p.nitroLevel, nitroActive: p.nitroActive,
      position: p.placeLive, lap: Math.min(p.lap + 1, TOTAL_LAPS), laps: TOTAL_LAPS, completedLaps: p.lap,
      time: this.raceTime, bestLap: p.bestLap,
      offroad: p.offroad,
      tower,
      cars: carsMini,
      player: { x: p.pos.x, z: p.pos.z, yaw: p.yaw, place: p.placeLive, carId: p.carId, name: p.name, extraId: p.extraId },
    });
  }
}

function rearWheels(car) { return car.rearWheels && car.rearWheels.length ? car.rearWheels : car.wheels; }
function speedN(car) { return clamp(Math.abs(car.speed) / car.spec.baseTop, 0, 1.35); }
