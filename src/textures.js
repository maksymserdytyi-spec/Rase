import * as THREE from '../vendor/three.module.js';
import { canvasTexture, heightToNormalCanvas, rng, fbm, paintGeometry, TAU, clamp, lerp } from './utils.js';

const texCache = new Map();
const cached = (key, fn) => { if (!texCache.has(key)) texCache.set(key, fn()); return texCache.get(key); };

function pixelCanvas(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a = 255] = fn(x / w, y / h, x, y);
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, ctx };
}

/** Seamless-in-Y muddy jungle rally surface. */
export function roadTextures() {
  return cached('road', () => {
    const W = 512, H = 1024;
    const rand = rng(1337);
    // ---------- height field ----------
    const { canvas: hc } = pixelCanvas(W, H, (u, v) => {
      // periodic along V
      const nx = u * 4, ny = v * 8;
      const wrapNoise = fbm(nx + Math.cos(ny * Math.PI) * 1.8, Math.sin(ny * Math.PI) * 1.8 + nx * 0.3, 3);
      const rut = -0.28 * (Math.exp(-Math.pow((u - 0.22) / 0.045, 2)) + Math.exp(-Math.pow((u - 0.78) / 0.045, 2)));
      const centerRidge = 0.16 * Math.exp(-Math.pow((u - 0.5) / 0.11, 2));
      const h = clamp(0.5 + wrapNoise * 0.34 + rut + centerRidge + (fbm(u * 22, v * 44, 2) - 0.5) * 0.22, 0, 1);
      const c = Math.round(h * 255);
      return [c, c, c, 255];
    });
    const hctx = hc.getContext('2d');
    // wet patches & stones on height map
    const wetSpots = [];
    for (let i = 0; i < 16; i++) {
      const x = (0.12 + rand() * 0.76) * W, y = rand() * H;
      const rx = 18 + rand() * 52, ry = 26 + rand() * 80;
      wetSpots.push({ x, y, rx, ry, rot: (rand() - 0.5) * 0.8 });
      for (const dy of [-H, 0, H]) {
        const g = hctx.createRadialGradient(x, y + dy, 0, x, y + dy, Math.max(rx, ry));
        g.addColorStop(0, 'rgba(20,20,20,0.85)'); g.addColorStop(0.62, 'rgba(30,30,30,0.65)'); g.addColorStop(1, 'rgba(30,30,30,0)');
        hctx.save(); hctx.translate(x, y + dy); hctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); hctx.translate(-x, -(y + dy));
        hctx.fillStyle = g; hctx.beginPath(); hctx.arc(x, y + dy, Math.max(rx, ry), 0, TAU); hctx.fill(); hctx.restore();
      }
    }
    const stones = [];
    for (let i = 0; i < 170; i++) {
      const s = { x: rand() * W, y: rand() * H, r: 1.5 + Math.pow(rand(), 2) * 7.5, a: rand() * TAU, tone: 0.85 + rand() * 0.35 };
      stones.push(s);
      for (const dy of [-H, 0, H]) {
        const g = hctx.createRadialGradient(s.x, s.y + dy, 0, s.x, s.y + dy, s.r);
        g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.7, 'rgba(200,200,200,0.5)'); g.addColorStop(1, 'rgba(120,120,120,0)');
        hctx.fillStyle = g; hctx.beginPath(); hctx.ellipse(s.x, s.y + dy, s.r * 1.25, s.r * 0.8, s.a, 0, TAU); hctx.fill();
      }
    }
    const normalCanvas = heightToNormalCanvas(hc, 3.2);
    const normalMap = canvasTexture(W, H, ctx => ctx.drawImage(normalCanvas, 0, 0), { srgb: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });

    // ---------- albedo ----------
    const map = canvasTexture(W, H, (ctx) => {
      const rr = rng(4242);
      // base clay/golden mud
      const bg = ctx.createLinearGradient(0, 0, W, 0);
      bg.addColorStop(0, '#4c3d2c'); bg.addColorStop(0.18, '#6c583e'); bg.addColorStop(0.5, '#80694a');
      bg.addColorStop(0.82, '#6b573d'); bg.addColorStop(1, '#493b2b');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      // periodic-ish noise dashes
      for (let i = 0; i < 9000; i++) {
        const x = rr() * W, y = rr() * H, l = 2 + rr() * 9;
        const light = rr() > 0.5;
        ctx.strokeStyle = light ? `rgba(214,190,148,${0.03 + rr() * 0.1})` : `rgba(38,27,16,${0.04 + rr() * 0.13})`;
        ctx.lineWidth = 1 + rr() * 3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rr() - 0.5) * 7, y + l); ctx.stroke();
      }
      // deep wheel ruts
      for (const cx of [0.22, 0.78]) {
        for (let k = 0; k < 5; k++) {
          ctx.strokeStyle = `rgba(34,24,15,${0.1 + k * 0.035})`;
          ctx.lineWidth = 10 - k * 1.5;
          ctx.beginPath();
          for (let y = -20; y <= H + 20; y += 16) {
            const x = cx * W + Math.sin(y * 0.021 + k * 0.3 + cx * 9) * 9 + (k - 2) * 3;
            y === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      // dry center ridge strokes
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(186,158,112,${0.05 + rr() * 0.12})`;
        ctx.beginPath(); ctx.ellipse(W * 0.5 + (rr() - 0.5) * 130, rr() * H, 8 + rr() * 22, 2 + rr() * 5, 0, 0, TAU); ctx.fill();
      }
      // wet patches
      for (const w of wetSpots) {
        for (const dy of [-H, 0, H]) {
          const g = ctx.createRadialGradient(w.x, w.y + dy, 0, w.x, w.y + dy, Math.max(w.rx, w.ry));
          g.addColorStop(0, 'rgba(27,31,27,0.78)'); g.addColorStop(0.55, 'rgba(37,35,27,0.55)'); g.addColorStop(1, 'rgba(45,36,25,0)');
          ctx.save(); ctx.translate(w.x, w.y + dy); ctx.rotate(w.rot); ctx.scale(w.rx / Math.max(w.rx, w.ry), w.ry / Math.max(w.rx, w.ry)); ctx.translate(-w.x, -(w.y + dy));
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w.x, w.y + dy, Math.max(w.rx, w.ry), 0, TAU); ctx.fill(); ctx.restore();
          // sky reflection glint
          ctx.fillStyle = 'rgba(150,190,185,0.11)';
          ctx.beginPath(); ctx.ellipse(w.x - w.rx * 0.2, w.y + dy - w.ry * 0.15, w.rx * 0.36, w.ry * 0.16, w.rot, 0, TAU); ctx.fill();
        }
      }
      // scattered stones
      for (const s of stones) {
        for (const dy of [-H, 0, H]) {
          const g = ctx.createRadialGradient(s.x - s.r * 0.25, s.y + dy - s.r * 0.25, 0, s.x, s.y + dy, s.r);
          g.addColorStop(0, `rgba(${150 * s.tone | 0},${142 * s.tone | 0},${122 * s.tone | 0},0.95)`);
          g.addColorStop(1, 'rgba(56,46,34,0.85)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(s.x, s.y + dy, s.r * 1.12, s.r * 0.74, s.a, 0, TAU); ctx.fill();
        }
      }
      // fallen leaves and twigs
      for (let i = 0; i < 170; i++) {
        const x = rr() * W, y = rr() * H, a = rr() * TAU, r = 4 + rr() * 9;
        const pal = ['#7a8a37', '#a4923a', '#496a2b', '#8a5a2c', '#c1a13d', '#3e6b3a'];
        ctx.fillStyle = pal[(rr() * pal.length) | 0];
        ctx.globalAlpha = 0.35 + rr() * 0.45;
        for (const dy of [-H, 0, H]) {
          ctx.save(); ctx.translate(x, y + dy); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.38, 0, 0, TAU); ctx.fill(); ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      // roots / cracks
      for (let i = 0; i < 12; i++) {
        ctx.strokeStyle = `rgba(42,29,18,${0.35 + rr() * 0.25})`; ctx.lineWidth = 1.5 + rr() * 3.5; ctx.lineCap = 'round';
        let x = rr() * W, y = rr() * H;
        ctx.beginPath(); ctx.moveTo(x, y);
        const dir = rr() * 0.7 - 0.35;
        for (let s = 0; s < 7; s++) { x += (rr() - 0.5) * 38 + dir * 24; y += 12 + rr() * 20; ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });

    // ---------- roughness ----------
    const roughnessMap = canvasTexture(W, H, (ctx) => {
      const rr = rng(9001);
      ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 5000; i++) {
        const c = 190 + (rr() * 60 | 0);
        ctx.fillStyle = `rgba(${c},${c},${c},0.3)`;
        ctx.fillRect(rr() * W, rr() * H, 2 + rr() * 12, 2 + rr() * 16);
      }
      for (const w of wetSpots) {
        for (const dy of [-H, 0, H]) {
          const g = ctx.createRadialGradient(w.x, w.y + dy, 0, w.x, w.y + dy, Math.max(w.rx, w.ry));
          g.addColorStop(0, 'rgba(28,28,28,0.95)'); g.addColorStop(0.6, 'rgba(55,55,55,0.8)'); g.addColorStop(1, 'rgba(180,180,180,0)');
          ctx.save(); ctx.translate(w.x, w.y + dy); ctx.rotate(w.rot); ctx.scale(w.rx / Math.max(w.rx, w.ry), w.ry / Math.max(w.rx, w.ry)); ctx.translate(-w.x, -(w.y + dy));
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w.x, w.y + dy, Math.max(w.rx, w.ry), 0, TAU); ctx.fill(); ctx.restore();
        }
      }
    }, { srgb: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });

    return { map, normalMap, roughnessMap };
  });
}

export function groundTextures() {
  return cached('ground', () => {
    const W = 512, H = 512;
    const { canvas: hc } = pixelCanvas(W, H, (u, v) => {
      const x = Math.cos(u * TAU) * 1.6 + 3, y = Math.sin(u * TAU) * 1.6 + Math.cos(v * TAU) * 1.6 + 4;
      const h = 0.5 + 0.3 * Math.sin(v * TAU + Math.sin(u * TAU * 2) * 1.5) * 0.5 + 0.25 * fbm(x * 2, y * 2, 3);
      const c = Math.round(clamp(h, 0, 1) * 255); return [c, c, c, 255];
    });
    const nCanvas = heightToNormalCanvas(hc, 1.8);
    const normalMap = canvasTexture(W, H, ctx => ctx.drawImage(nCanvas, 0, 0), { srgb: false, repeat: [22, 22] });
    const map = canvasTexture(W, H, (ctx) => {
      const rr = rng(777);
      ctx.fillStyle = '#234127'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 3800; i++) {
        const x = rr() * W, y = rr() * H, r = 3 + rr() * 24;
        const pal = ['#1c3520', '#2c502a', '#396133', '#456b32', '#2a4526', '#4a4a27', '#5a482b', '#203d2b', '#31563c'];
        ctx.globalAlpha = 0.16 + rr() * 0.35;
        ctx.fillStyle = pal[(rr() * pal.length) | 0];
        for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
          ctx.beginPath(); ctx.ellipse(x + dx, y + dy, r, r * (0.45 + rr() * 0.4), rr() * TAU, 0, TAU); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 260; i++) {
        const x = rr() * W, y = rr() * H;
        ctx.strokeStyle = rr() > 0.5 ? 'rgba(92,120,56,0.45)' : 'rgba(30,42,20,0.5)';
        ctx.lineWidth = 1 + rr() * 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 6, y - 8, x + (rr() - 0.5) * 16, y - 10 - rr() * 8); ctx.stroke();
      }
    }, { repeat: [22, 22], anisotropy: 8 });
    return { map, normalMap };
  });
}

export function shoulderTextures() {
  return cached('shoulder', () => {
    const W = 512, H = 512;
    const map = canvasTexture(W, H, (ctx) => {
      const rr = rng(919);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#4c3c28'); g.addColorStop(0.5, '#5a4a2e'); g.addColorStop(1, '#3d4a27');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) {
        const x = rr() * W, y = rr() * H, r = 4 + rr() * 28;
        const pal = ['#3f5229', '#566232', '#6a5a36', '#42402a', '#314b29', '#6f7b3e', '#7d663c', '#362f22'];
        ctx.globalAlpha = 0.15 + rr() * 0.4; ctx.fillStyle = pal[(rr() * pal.length) | 0];
        for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
          ctx.beginPath(); ctx.ellipse(x + dx, y + dy, r, r * 0.6, rr() * 3, 0, TAU); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }, { repeat: [3, 40], anisotropy: 4 });
    return map;
  });
}

export function waterNormalTexture() {
  return cached('waterNormal', () => {
    const S = 256;
    const { canvas: hc } = pixelCanvas(S, S, (u, v) => {
      const k = TAU;
      const h = 0.5 + 0.22 * Math.sin(u * k * 3 + Math.sin(v * k * 2) * 1.3) + 0.18 * Math.sin(v * k * 4 + Math.cos(u * k) * 1.2) + 0.1 * Math.sin((u + v) * k * 5);
      const c = Math.round(clamp(h, 0, 1) * 255); return [c, c, c, 255];
    });
    const nc = heightToNormalCanvas(hc, 1.7);
    return canvasTexture(S, S, ctx => ctx.drawImage(nc, 0, 0), { srgb: false, repeat: [3, 3] });
  });
}

export function glowTexture(color = '255,255,255') {
  return cached('glow' + color, () => canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(0.25, `rgba(${color},0.75)`); g.addColorStop(0.6, `rgba(${color},0.22)`); g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

export function sunTexture() {
  return cached('sun', () => canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,252,230,1)'); g.addColorStop(0.12, 'rgba(255,238,180,0.95)');
    g.addColorStop(0.3, 'rgba(255,200,110,0.35)'); g.addColorStop(0.65, 'rgba(255,160,70,0.1)'); g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

/** Blue hoodie with fish scales. */
export function fishScaleTexture() {
  return cached('fishScale', () => canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1c50b9'); g.addColorStop(1, '#133b91'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const r = 22;
    for (let row = -1; row < 9; row++) {
      for (let col = -1; col < 8; col++) {
        const x = col * r * 1.72 + (row % 2 ? r * 0.86 : 0);
        const y = row * r * 0.88;
        ctx.beginPath(); ctx.arc(x, y, r, 0.12, Math.PI - 0.12);
        ctx.strokeStyle = 'rgba(126,183,255,0.72)'; ctx.lineWidth = 3.2; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y - 3, r - 5, 0.25, Math.PI - 0.25);
        ctx.strokeStyle = 'rgba(11,36,104,0.55)'; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(x - 4, y + 6, r * 0.46, 0.3, 1.5);
        ctx.strokeStyle = 'rgba(167,208,255,0.3)'; ctx.lineWidth = 2.2; ctx.stroke();
      }
    }
  }, { repeat: [2, 2], anisotropy: 4 }));
}

export function fishSkinTexture() {
  return cached('fishSkin', () => canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#0d4a55'); g.addColorStop(0.45, '#2d98a0'); g.addColorStop(0.7, '#8fd6cf'); g.addColorStop(1, '#d7efe0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 14; row++) for (let col = 0; col < 12; col++) {
      const x = col * 23 + (row % 2 ? 11 : 0), y = row * 20;
      ctx.beginPath(); ctx.arc(x, y, 12, 0.2, Math.PI - 0.2);
      ctx.strokeStyle = 'rgba(8,48,62,0.5)'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - 1, y - 2, 8, 0.4, 2.3);
      ctx.strokeStyle = 'rgba(220,255,245,0.33)'; ctx.lineWidth = 1.8; ctx.stroke();
    }
    // back darker stripe
    ctx.fillStyle = 'rgba(5,38,58,0.35)'; ctx.fillRect(w * 0.44, 0, w * 0.12, h);
  }, { repeat: [1, 1], anisotropy: 4 }));
}

export function denimTexture() {
  return cached('denim', () => canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#28558c'; ctx.fillRect(0, 0, w, h);
    for (let i = -h; i < w + h; i += 4) {
      ctx.strokeStyle = 'rgba(120,165,215,0.35)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
      ctx.strokeStyle = 'rgba(15,38,78,0.35)';
      ctx.beginPath(); ctx.moveTo(i + 2, 0); ctx.lineTo(i + h + 2, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 3) { ctx.fillStyle = 'rgba(200,220,250,0.08)'; ctx.fillRect(0, y, w, 1); }
  }, { repeat: [3, 3] }));
}

export function checkerTexture(cols = 8, rows = 2) {
  return cached('checker' + cols + 'x' + rows, () => canvasTexture(512, 128, (ctx, w, h) => {
    const cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#111310' : '#f3efe2'; ctx.fillRect(x * cw, y * ch, cw, ch);
    }
    ctx.fillStyle = 'rgba(44,32,20,0.22)'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(50,40,25,${Math.random() * 0.15})`; ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 9, 0, TAU); ctx.fill(); }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

export function signTexture({ title, sub = '', bg = '#123f35', fg = '#fff6dd', accent = '#ffd05a', border = true }) {
  return cached('sign' + title + sub + bg + fg + accent, () => canvasTexture(1024, 360, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // wooden / painted texture
    for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(${Math.random() > .5 ? 255 : 0},${Math.random() > .5 ? 255 : 0},200,0.028)`; ctx.fillRect(Math.random() * w, 0, 2 + Math.random() * 12, h); }
    if (border) { ctx.strokeStyle = accent; ctx.lineWidth = 16; ctx.strokeRect(22, 22, w - 44, h - 44); ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 5; ctx.strokeRect(40, 40, w - 80, h - 80); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    let fs = 150;
    ctx.font = `900 ${fs}px Unbounded, Manrope, sans-serif`;
    while (ctx.measureText(title).width > w - 150 && fs > 40) { fs -= 6; ctx.font = `900 ${fs}px Unbounded, Manrope, sans-serif`; }
    ctx.fillText(title, w / 2, sub ? h * 0.43 : h * 0.52);
    if (sub) {
      ctx.font = '800 52px Manrope, sans-serif'; ctx.fillStyle = accent;
      ctx.fillText(sub, w / 2, h * 0.76);
    }
    // splatter / wear
    for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(20,25,15,${0.04 + Math.random() * 0.06})`; ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 6 + Math.random() * 30, 0, TAU); ctx.fill(); }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 8 }));
}

export function chevronTexture(dir = 1) {
  return cached('chevron' + dir, () => canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#161b15'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 44; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
    for (let i = 0; i < 4; i++) {
      const cx = 70 + i * 118;
      ctx.beginPath();
      ctx.moveTo(cx - dir * 36, 30); ctx.lineTo(cx + dir * 42, h / 2); ctx.lineTo(cx - dir * 36, h - 30); ctx.stroke();
    }
    ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    for (let i = 0; i < 80; i++) { ctx.fillStyle = `rgba(40,32,20,${Math.random() * 0.2})`; ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 16, 0, TAU); ctx.fill(); }
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

export function numberTexture(number, bg = '#f6f0dd', fg = '#161b15') {
  return cached('num' + number + bg + fg, () => canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(w / 2, h / 2, 112, 0, TAU); ctx.fill();
    ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.stroke();
    ctx.fillStyle = fg; ctx.font = '900 136px Unbounded, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(number), w / 2, h / 2 + 8);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

export function plateTexture(text, bg = '#f2ead1', fg = '#1a1d18') {
  return cached('plate' + text + bg, () => canvasTexture(384, 128, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = fg; ctx.font = '900 58px Unbounded, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

/** Small decal for Li-Li or extra badges. */
export function textSign(text, bg = '#2a1454', fg = '#f6e9ff', font = '900 150px Unbounded, sans-serif') {
  return cached('txt' + text + bg + fg, () => canvasTexture(512, 192, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2 + 8);
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }));
}

export function leafLitterTexture() { return groundTextures().map; }
