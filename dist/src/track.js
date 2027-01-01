import * as THREE from '../vendor/three.module.js';
import { clamp, TAU } from './utils.js';

/**
 * Closed rally loop through the jungle.
 * Coordinates are [x, z]; the racing direction is the order of the array.
 * The start/finish line is placed on the long straight around x = 0, z = 0.
 */
const CONTROL = [
  [0, -20], [0, 30], [10, 68], [36, 98], [74, 112], [114, 100],
  [142, 68], [152, 25], [142, -18], [116, -50], [82, -68], [48, -84],
  [8, -94], [-40, -78], [-48, -50], [-22, -24],
];

export const ROAD_HALF = 6.2;
export const SHOULDER = 2.6;

export class Track {
  constructor() {
    this.points = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(this.points, true, 'centripetal', 0.5);
    this.N = 900;
    const raw = this.curve.getSpacedPoints(this.N); // N+1 points, last == first
    // Find the sample nearest to the start straight reference (x=0, z=0), then rotate so it is index 0.
    let best = 0, bestD = Infinity;
    for (let i = 0; i < this.N; i++) {
      const d = raw[i].x * raw[i].x + raw[i].z * raw[i].z;
      if (d < bestD) { bestD = d; best = i; }
    }
    const ordered = [];
    for (let i = 0; i < this.N; i++) ordered.push(raw[(best + i) % this.N].clone());
    // Make sure the loop runs toward +Z at the start line (left-hand drive forward = +Z).
    if (ordered[1].z < ordered[0].z) ordered.reverse();
    this.samples = ordered;
    this.length = this.curve.getLength();

    this.tan = []; this.right = []; this.curv = []; this.dist = [];
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const p = this.samples[i], a = this.samples[(i - 1 + N) % N], b = this.samples[(i + 1) % N];
      const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
      this.tan.push(new THREE.Vector2(tx / l, tz / l));
      // right-hand normal for forward (tx,tz), with +X right and +Z forward
      this.right.push(new THREE.Vector2(tz / l, -tx / l));
    }
    for (let i = 0; i < N; i++) {
      const t0 = this.tan[(i - 1 + N) % N], t1 = this.tan[(i + 1) % N];
      const cross = t0.x * t1.y - t0.y * t1.x;
      const dot = clamp(t0.x * t1.x + t0.y * t1.y, -1, 1);
      this.curv.push(THREE.MathUtils.clamp(Math.atan2(cross, dot) * 0.5, -0.5, 0.5));
    }
    let d = 0;
    for (let i = 0; i < N; i++) {
      this.dist.push(d);
      const a = this.samples[i], b = this.samples[(i + 1) % N];
      d += Math.hypot(b.x - a.x, b.z - a.z);
    }
    // real loop length from samples (more accurate than curve.getLength for spacing)
    this.sampleLen = d;
    this.step = this.sampleLen / N;

    // Curvature-based speed hints (lower = tighter corner), smoothed over a window.
    this.speedHint = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let sum = 0, w = 0;
      for (let k = -16; k <= 16; k++) {
        const c = Math.abs(this.curv[(i + k + N) % N]);
        const wk = 1 - Math.abs(k) / 18;
        sum += c * wk; w += wk;
      }
      this.speedHint[i] = clamp(1 - (sum / w) * 6.5, 0.38, 1);
    }
    // world bounds for minimap
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.samples) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  wrap(i) { const N = this.N; return ((i % N) + N) % N; }

  pointAt(idx) { return this.samples[this.wrap(Math.round(idx))]; }
  tangentAt(idx) { return this.tan[this.wrap(Math.round(idx))]; }
  rightAt(idx) { return this.right[this.wrap(Math.round(idx))]; }
  curvatureAt(idx) { return this.curv[this.wrap(Math.round(idx))]; }

  /** World position at fractional sample index + lateral offset (positive = right of track). */
  posAt(idx, lateral = 0, y = 0, out = new THREE.Vector3()) {
    const f = this.wrap(idx);
    const i0 = Math.floor(f) % this.N, i1 = (i0 + 1) % this.N, t = f - Math.floor(f);
    const a = this.samples[i0], b = this.samples[i1];
    const r = this.right[i0];
    out.set(a.x + (b.x - a.x) * t + r.x * lateral, y, a.z + (b.z - a.z) * t + r.y * lateral);
    return out;
  }

  /** Unit forward (x,z) at fractional sample index. */
  dirAt(idx, out = new THREE.Vector2()) {
    const f = this.wrap(idx);
    const i0 = Math.floor(f) % this.N, i1 = (i0 + 1) % this.N, t = f - Math.floor(f);
    const a = this.tan[i0], b = this.tan[i1];
    out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    const l = Math.hypot(out.x, out.y) || 1; out.x /= l; out.y /= l;
    return out;
  }

  /**
   * Project a world position onto the loop.
   * hint = previous sample index (or -1 for a full search). range = samples to scan around hint.
   */
  project(x, z, hint = -1, range = 46) {
    const N = this.N;
    let bi = 0, bd = Infinity;
    if (hint < 0 || range >= N / 2) {
      for (let i = 0; i < N; i++) {
        const p = this.samples[i], dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; bi = i; }
      }
    } else {
      for (let k = -range; k <= range; k++) {
        const i = this.wrap(hint + k);
        const p = this.samples[i], dx = x - p.x, dz = z - p.z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; bi = i; }
      }
    }
    // refine with neighboring segments for sub-sample accuracy along the tangent
    const p = this.samples[bi], t = this.tan[bi], r = this.right[bi];
    const dx = x - p.x, dz = z - p.z;
    const along = dx * t.x + dz * t.y;
    const lateral = dx * r.x + dz * r.y;
    const frac = clamp(along / this.step, -0.5, 0.5);
    return { idx: bi, exact: this.wrap(bi + frac), lateral, dist: Math.abs(lateral), ahead: along };
  }

  /** Tangent angle (yaw) at fractional index: forward=(sin yaw, cos yaw). */
  yawAt(idx) { const d = this.dirAt(idx); return Math.atan2(d.x, d.y); }

  /** Signed progress index in [0,N) from idx a to idx b, shortest wrap. */
  idxDelta(a, b) {
    const N = this.N; let d = b - a;
    if (d > N / 2) d -= N; else if (d < -N / 2) d += N;
    return d;
  }
}
