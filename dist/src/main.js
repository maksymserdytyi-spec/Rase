import * as THREE from '../vendor/three.module.js';
import { Showcase } from './showcase.js';
import { Race } from './race.js';
import { GameAudio } from './audio.js';
import { HEROES, CARS, EXTRAS, PRIZES, PRIZE_TOTALS, INITIAL_WALLET, TOTAL_LAPS } from './data.js';
import { clamp, TAU } from './utils.js';

const $ = id => document.getElementById(id);
const SAVE_KEY = 'jungle-rally-save-v1';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------------------
// Persistent state
// ---------------------------------------------------------------------------
function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { return {}; }
}
const saved = loadSave();
const state = {
  wallet: Number.isFinite(saved.wallet) ? Math.max(0, Math.floor(saved.wallet)) : INITIAL_WALLET,
  owned: new Set(Array.isArray(saved.owned) ? saved.owned.filter(id => CARS.some(c => c.id === id)) : []),
  heroId: HEROES.some(h => h.id === saved.heroId) ? saved.heroId : 'ron',
  carId: 'red',
  extraId: EXTRAS.some(e => e.id === saved.extraId) ? saved.extraId : 'nitro',
  muted: !!saved.muted,
  step: 0,
  mode: 'landing',
  busy: false,
};
state.owned.add('red');
if (CARS.some(c => c.id === saved.carId) && state.owned.has(saved.carId)) state.carId = saved.carId;

function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      wallet: state.wallet, owned: [...state.owned], heroId: state.heroId, carId: state.carId, extraId: state.extraId, muted: state.muted,
    }));
  } catch (e) {}
}

const audio = new GameAudio();
audio.muted = state.muted;

// ---------------------------------------------------------------------------
// Renderer + Showcase
// ---------------------------------------------------------------------------
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
} catch (err) {
  const loadingEl = $('loading');
  const span = loadingEl && loadingEl.querySelector('span');
  if (span) span.textContent = '3D-графіка недоступна у цьому браузері';
  throw err;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.07;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const showcase = new Showcase(renderer);
let race = null;

const STEP_META = [
  {
    kind: 'hero', kicker: 'КРОК 1 З 3 · ПІЛОТ', title: 'Обери героя',
    desc: 'Двоє легенд джунглів — обери, хто поведе тебе до фінішу. Сила чи швидкість?',
    items: HEROES,
  },
  {
    kind: 'car', kicker: 'КРОК 2 З 3 · БОЛІД', title: 'Обери машину',
    desc: 'Red-Rud, чорний джип Arat із полосами або фіолетова мрія Li-Li, усипана фіалками.',
    items: CARS,
  },
  {
    kind: 'extra', kicker: 'КРОК 3 З 3 · ЗДІБНІСТЬ', title: 'Обери додаткове',
    desc: 'Одна здібність на всю гонку: турбо-нектар, дух ягуара або тотем-оберіг.',
    items: EXTRAS,
  },
];

const thumbs = {};
let dialArcLen = 330.7;
const hudEls = {
  pos: $('hud-pos'), lap: $('hud-lap'), timer: $('hud-timer'), best: $('hud-best'),
  speed: $('speed-num'), dial: $('dial-arc'), nitroFill: $('nitro-fill'), nitroBtn: document.querySelector('[data-control="nitro"]'),
  tower: $('tower'), wallet: $('hud-wallet'), banner: $('race-banner'), countdown: $('countdown-text'),
  cards: $('cards'), steps: $('steps'), toast: $('toast'),
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function fmtTime(sec) {
  sec = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}
function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
let toastTimer = 0;
function showToast(text, gold = false) {
  if (!hudEls.toast) return;
  hudEls.toast.textContent = text;
  hudEls.toast.classList.toggle('gold', gold);
  hudEls.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hudEls.toast.classList.remove('show'), 3000);
}
let bannerTime = 0;
function showBanner(text, duration = 1.8, gold = false) {
  const el = hudEls.banner; if (!el) return;
  if (!text) { el.classList.remove('show'); bannerTime = 0; return; }
  el.textContent = text;
  el.style.borderColor = gold ? 'rgba(255,207,90,.65)' : '';
  el.style.color = gold ? '#ffcf5a' : '';
  el.classList.add('show');
  bannerTime = duration;
}
function updateWalletUI() {
  const t = `$${state.wallet}`;
  setText($('wallet-amount'), t);
  setText(hudEls.wallet, t);
}
function applySoundUI() {
  document.querySelectorAll('[data-sound]').forEach(b => b.classList.toggle('muted', state.muted));
}

// ---------------------------------------------------------------------------
// Thumbnails + selection cards
// ---------------------------------------------------------------------------
function makeThumbs() {
  for (const h of HEROES) thumbs['hero:' + h.id] = showcase.makeThumbnail('hero', h.id);
  for (const c of CARS) thumbs['car:' + c.id] = showcase.makeThumbnail('car', c.id);
  for (const e of EXTRAS) thumbs['extra:' + e.id] = showcase.makeThumbnail('extra', e.id);
}

function currentItem() {
  const meta = STEP_META[state.step];
  const sel = state.step === 0 ? state.heroId : state.step === 1 ? state.carId : state.extraId;
  return meta.items.find(i => i.id === sel) || meta.items[0];
}
function itemStats(step, item) {
  if (step === 0) return item.stats;
  if (step === 2) return item.stats;
  return [
    { label: 'ШВИДКІСТЬ', value: String(item.topSpeed), unit: 'км/год', bar: item.topSpeed / 96 },
    { label: 'РОЗГІН 0–70', value: item.accelTime.toFixed(1), unit: 'с', bar: clamp(1.16 - item.accelTime / 10, 0.25, 0.95) },
    { label: 'КЕРУВАННЯ', value: item.handling.toFixed(1), unit: '/10', bar: item.handling / 10 },
  ];
}

function cardBadge(step, item, selected) {
  if (step === 0) return { text: item.id === 'ron' ? 'ВАЖКИЙ' : 'ЛЕГКА', cls: '' };
  if (step === 1) {
    if (state.owned.has(item.id)) return selected ? { text: 'ОБРАНО', cls: 'chosen' } : { text: 'У ГАРАЖІ', cls: 'owned' };
    return { text: `$${item.price}`, cls: 'price' };
  }
  return selected ? { text: 'ОБРАНО', cls: 'chosen' } : { text: 'БОНУС', cls: '' };
}

function renderCards() {
  const step = state.step, meta = STEP_META[step], sel = currentItem();
  hudEls.cards.innerHTML = meta.items.map((item, i) => {
    const selected = item.id === sel.id;
    const locked = step === 1 && !state.owned.has(item.id) && item.price > 0;
    const badge = cardBadge(step, item, selected);
    const img = thumbs[`${meta.kind}:${item.id}`];
    const chips = item.chips.map((c, k) => `<span class="chip ${k === 0 ? 'lime' : ''}">${esc(c)}</span>`).join('') +
      (locked ? `<span class="chip gold">Ціна $${item.price}</span>` : '');
    return `<button class="card${selected ? ' selected' : ''}${locked ? ' locked' : ''}" role="option" aria-selected="${selected}" data-id="${item.id}" type="button">
      <span class="card-media" style="--tint-a:${item.tintA};--tint-b:${item.tintB}">
        <span class="card-disc"></span>
        <span class="card-no">${String(i + 1).padStart(2, '0')}</span>
        <span class="card-badge ${badge.cls}">${esc(badge.text)}</span>
        ${img ? `<img src="${img}" alt="${esc(item.name)}" draggable="false">` : ''}
      </span>
      <span class="card-body">
        <span class="card-role">${esc(item.role)}</span>
        <span class="card-name">${esc(item.name)}</span>
        <span class="card-desc">${esc(item.desc)}</span>
        <span class="card-chips">${chips}</span>
      </span>
    </button>`;
  }).join('');
  hudEls.cards.querySelectorAll('.card').forEach(btn => {
    btn.addEventListener('click', () => pickItem(btn.dataset.id));
  });
  // On narrow screens keep the selected card in view.
  requestAnimationFrame(() => {
    if (hudEls.cards.scrollWidth > hudEls.cards.clientWidth + 4) {
      const el = hudEls.cards.querySelector('.card.selected');
      if (el) hudEls.cards.scrollTo({ left: Math.max(0, el.offsetLeft - 18), behavior: 'smooth' });
    }
  });
}

function renderSelection() {
  const step = state.step, meta = STEP_META[step], item = currentItem();
  const items = meta.items, idx = Math.max(0, items.findIndex(i => i.id === item.id));
  showcase.show(meta.kind, item.id);

  setText($('meta-index'), `${String(idx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`);
  setText($('meta-name'), item.name);
  setText($('meta-role'), item.role);
  setText($('stage-kicker'), meta.kicker);
  setText($('stage-title'), meta.title);
  setText($('stage-desc'), meta.desc);
  setText($('panel-count'), `${String(idx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`);

  $('stats').innerHTML = itemStats(step, item).map(s =>
    `<div class="stat"><span class="s-label">${esc(s.label)}</span><span class="s-val">${esc(String(s.value))}<small>${esc(s.unit)}</small></span><span class="s-bar"><i style="width:${Math.round(clamp(s.bar, 0, 1) * 100)}%"></i></span></div>`
  ).join('');

  hudEls.steps.querySelectorAll('li').forEach((li, i) => {
    li.classList.toggle('active', i === step);
    li.classList.toggle('done', i < step);
    li.classList.toggle('locked', false);
  });

  // Primary button + contextual hint
  let label = 'Далі', disabled = false;
  let hint = 'Клікай на картку або гортай стрілками ← →';
  if (step === 1) {
    const car = CARS.find(c => c.id === state.carId) || CARS[0];
    if (car.price > 0 && !state.owned.has(car.id)) {
      if (state.wallet >= car.price) {
        label = `Купити ${car.name} · $${car.price}`;
        hint = `${car.name} залишиться в гаражі назавжди. Нагорода за раунд — від $10 до $55.`;
      } else {
        label = `Купити ${car.name} · $${car.price}`;
        disabled = true;
        hint = `Не вистачає $${car.price - state.wallet}. Перемагай у гонках — за раунд платять $10–55.`;
      }
    } else {
      const locked = CARS.filter(c => c.price > 0 && !state.owned.has(c.id));
      if (!locked.length) hint = 'Усі машини в гаражі. Обирай ту, що до вподоби.';
      else hint = `Red-Rud уже твій. ${locked.map(c => `${c.name} відкриється за $${c.price}`).join(', ')} — або зароби гроші в гонках.`;
    }
  } else if (step === 0) {
    hint = 'Клікай на картку або гортай стрілками ← →. Далі — вибір машини.';
  } else {
    hint = 'Здібність діє всю гонку. Натисни «До старту», щоб виїхати на сельву.';
  }
  $('primary-label').textContent = label;
  $('primary-btn').disabled = disabled;
  setText($('panel-hint'), hint);
  renderCards();
  updateWalletUI();
}

function pickItem(id) {
  if (state.mode !== 'select') return;
  audio.ensure(); audio.select();
  const meta = STEP_META[state.step];
  if (!meta.items.some(i => i.id === id)) return;
  if (state.step === 0) state.heroId = id;
  else if (state.step === 1) state.carId = id;
  else state.extraId = id;
  saveState();
  renderSelection();
}

function setStep(step) {
  state.step = clamp(step, 0, 2);
  saveState();
  renderSelection();
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function enterSelect() {
  audio.ensure(); audio.click();
  $('landing').classList.add('hidden');
  $('results').classList.add('hidden');
  $('race-ui').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('select-ui').classList.remove('hidden');
  state.mode = 'select';
  setStep(state.step);
}

function onPrimary() {
  if (state.mode !== 'select' || state.busy) return;
  audio.ensure();
  if (state.step === 0) {
    audio.click(); setStep(1);
  } else if (state.step === 1) {
    const car = CARS.find(c => c.id === state.carId) || CARS[0];
    if (car.price > 0 && !state.owned.has(car.id)) {
      if (state.wallet < car.price) { audio.deny(); showToast(`Не вистачає $${car.price - state.wallet}`); return; }
      state.wallet -= car.price;
      state.owned.add(car.id);
      saveState(); updateWalletUI();
      audio.buy();
      showToast(`${car.name} у гаражі! Тепер вона твоя.`, true);
      renderSelection();
      // Give a moment to admire the purchase, then move to extras on the next press.
      return;
    }
    audio.click(); setStep(2);
  } else {
    audio.click(); startRaceFlow();
  }
}

function exitToGarage(step = 0) {
  if (race) race.setPaused(false);
  clearControls();
  audio.stopEngine();
  $('pause').classList.add('hidden');
  $('results').classList.add('hidden');
  $('race-ui').classList.add('hidden');
  $('landing').classList.add('hidden');
  $('select-ui').classList.remove('hidden');
  showBanner('', 0);
  state.mode = 'select';
  setStep(step);
}

// ---------------------------------------------------------------------------
// Race lifecycle
// ---------------------------------------------------------------------------
function bindRaceCallbacks() {
  race.onCountdown = (text, n) => {
    const el = hudEls.countdown; if (!el) return;
    el.textContent = text;
    el.classList.remove('show', 'go');
    void el.offsetWidth; // restart CSS animation
    el.classList.add('show');
    if (text === 'GO!') el.classList.add('go');
    audio.countdown(text === 'GO!');
  };
  race.onLap = ({ lap, lapTime }) => {
    audio.lap();
    if (lap >= TOTAL_LAPS - 1) showBanner('ОСТАННЄ КОЛО! ТРИМАЙСЯ!', 2.2, true);
    else showBanner(`КОЛО ${lap + 1} З ${TOTAL_LAPS} · ${fmtTime(lapTime)}`, 2.0);
  };
  race.onFinish = res => { showResults(res); };
  race.onCrash = (kind, otherName) => {
    if (kind === 'nitro-empty') { audio.deny(); showToast('Нітро порожнє — зачекай на відновлення'); return; }
    if (kind === 'respawn') { audio.click(); showBanner('НА ТРАСУ!', 1.1); return; }
    const strength = typeof kind === 'number' ? kind : 1;
    audio.crash(strength);
    if (otherName) showBanner(`КОНТАКТ · ${String(otherName).toUpperCase()}`, 0.8);
  };
  race.onNitroStart = car => { if (car.isPlayer) { audio.boost(); showBanner('НІТРО!', 0.7); } };
  race.onHud = h => updateHud(h);
}

async function startRaceFlow() {
  if (state.busy) return;
  state.busy = true;
  audio.ensure(); audio.click();
  $('landing').classList.add('hidden');
  $('select-ui').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');

  if (!race) {
    const loadingEl = $('loading');
    const loaderText = loadingEl.querySelector('span');
    if (loaderText) loaderText.textContent = 'ГОТУЄМО ТРАСУ…';
    loadingEl.classList.remove('done');
    // Let the loading screen paint before the heavy world generation.
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 40))));
    try {
      race = new Race();
      bindRaceCallbacks();
      race.setSize(window.innerWidth, window.innerHeight);
      setupMinimap();
    } catch (err) {
      console.error('Не вдалося створити трасу', err);
      if (loaderText) loaderText.textContent = 'ПОМИЛКА 3D-СЦЕНИ. ОНОВИ СТОРІНКУ';
      state.busy = false;
      return;
    }
    if (loaderText) loaderText.textContent = 'ЗАВАНТАЖУЄМО ДЖУНГЛІ…';
    loadingEl.classList.add('done');
  }

  state.busy = false;
  state.mode = 'race';
  $('race-ui').classList.remove('hidden');
  clearControls();
  resetHud();
  showBanner('', 0);
  race.setSize(window.innerWidth, window.innerHeight);
  updateWalletUI();
  audio.startEngine();
  race.start({ heroId: state.heroId, carId: state.carId, extraId: state.extraId });
}

function resetHud() {
  setText(hudEls.pos, '6');
  setText(hudEls.lap, `КОЛО 1 / ${TOTAL_LAPS}`);
  hudEls.lap.classList.remove('final');
  setText(hudEls.timer, '00:00.0');
  setText(hudEls.best, 'Найкраще коло: —');
  setText(hudEls.speed, '0');
  hudEls.dial.style.strokeDashoffset = String(dialArcLen);
  hudEls.nitroFill.style.width = '100%';
  hudEls.tower.innerHTML = '';
  hudEls.countdown.classList.remove('show', 'go');
  lastTowerKey = '';
  lastMapDraw = 0;
  updateWalletUI();
}

function pauseRace() {
  if (state.mode !== 'race' || !race || race.paused) return;
  if (race.phase === 'finished' || race.phase === 'idle') return;
  audio.ensure(); audio.click();
  race.setPaused(true);
  clearControls();
  audio.stopEngine();
  $('pause').classList.remove('hidden');
}
function resumeRace() {
  if (state.mode !== 'race' || !race) return;
  audio.ensure(); audio.click();
  $('pause').classList.add('hidden');
  race.setPaused(false);
  audio.startEngine();
}

function showResults(res) {
  const place = res.place, pz = PRIZES[place - 1], total = PRIZE_TOTALS[place - 1];
  state.wallet += total;
  saveState();
  state.mode = 'results';
  clearControls();
  audio.stopEngine();
  audio.finish(place - 1);

  $('race-ui').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('results').classList.remove('hidden');

  const title = $('res-title');
  title.textContent = `${place} МІСЦЕ`;
  title.className = place === 2 ? 'silver' : place === 3 ? 'bronze' : '';
  const subs = [
    'Ти залишив позаду всю зграю! Джунглі аплодують.',
    'Зовсім трохи до золота — срібло твоє!',
    'Подіум твій — бронза з гучним характером!',
    'Стабільний фініш. Ще трохи — і будеш на подіумі.',
    'Майже! Наступний раунд може все змінити.',
    'Джунглі суворі сьогодні. Спробуй ще раз — і помстись!',
  ];
  setText($('res-sub'), subs[place - 1] || subs[5]);

  const head = `<div class="res-row head"><span>МІСЦЕ</span><span>ПІЛОТ</span><span>БОЛІД</span><span>ЧАС</span></div>`;
  $('res-table').innerHTML = head + res.rows.map(r => {
    const carDef = CARS.find(c => c.id === r.car);
    return `<div class="res-row${r.isPlayer ? ' me' : ''}" style="--c:${r.color}">
      <span class="r-pos">${r.place}</span>
      <div class="r-name"><span class="r-dot"></span><div><b>${esc(r.name)}${r.isPlayer ? ' · ТИ' : ''}</b><small>${esc(r.team)}</small></div></div>
      <span class="r-team">${esc(carDef ? carDef.name : '')}</span>
      <span class="r-time">${fmtTime(r.time)}</span>
    </div>`;
  }).join('');

  setText($('res-prize'), `$${total}`);
  const bonusLabel = res.playerFastest ? 'Найшвидше коло' : 'Бонус за чисті дуелі';
  $('res-breakdown').innerHTML =
    `<li><span>Нагорода за ${place} місце</span><b class="plus">+$${pz.base}</b></li>` +
    (pz.bonus > 0 ? `<li><span>${bonusLabel}</span><b class="plus">+$${pz.bonus}</b></li>` : '') +
    `<li><span>Найкраще коло</span><b>${fmtTime(res.bestLap)}</b></li>`;
  setText($('res-balance'), `$${state.wallet}`);
  updateWalletUI();

  const buyBtn = $('lili-buy-btn');
  // Offer the priciest locked car the player can already afford straight from the results screen.
  const affordable = CARS
    .filter(c => c.price > 0 && !state.owned.has(c.id) && state.wallet >= c.price)
    .sort((a, b) => b.price - a.price)[0];
  resultBuyId = affordable ? affordable.id : null;
  if (affordable) {
    buyBtn.hidden = false; buyBtn.disabled = false;
    buyBtn.textContent = `Відкрити ${affordable.name} · $${affordable.price}`;
  } else {
    buyBtn.hidden = true;
  }
}

// ---------------------------------------------------------------------------
// HUD + minimap
// ---------------------------------------------------------------------------
let lastTowerKey = '';
let lastMapDraw = 0;
let resultBuyId = null;
let mapBg = null, mapScale = 1, mapOx = 0, mapOy = 0;

function setupMinimap() {
  const t = race.track, cv = $('minimap'), size = 360, pad = 38;
  const w = t.bounds.maxX - t.bounds.minX, h = t.bounds.maxZ - t.bounds.minZ;
  mapScale = Math.min((size - pad * 2) / w, (size - pad * 2) / h);
  mapOx = (size - w * mapScale) / 2 - t.bounds.minX * mapScale;
  mapOy = (size - h * mapScale) / 2 - t.bounds.minZ * mapScale;
  const map = (x, z) => [x * mapScale + mapOx, z * mapScale + mapOy];
  mapBg = document.createElement('canvas'); mapBg.width = size; mapBg.height = size;
  const b = mapBg.getContext('2d');
  b.clearRect(0, 0, size, size);
  b.lineJoin = 'round'; b.lineCap = 'round';
  const path = new Path2D();
  for (let i = 0; i <= t.N; i += 3) {
    const p = t.samples[i % t.N], [px, py] = map(p.x, p.z);
    if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
  }
  path.closePath();
  b.strokeStyle = 'rgba(2,9,7,.85)'; b.lineWidth = 17; b.stroke(path);
  b.strokeStyle = 'rgba(216,255,95,.2)'; b.lineWidth = 11; b.stroke(path);
  b.strokeStyle = 'rgba(247,243,230,.86)'; b.lineWidth = 2.4; b.stroke(path);
  // start / finish marker
  const [sx, sy] = map(t.samples[0].x, t.samples[0].z);
  const r = t.right[0]; let rx = r.x * mapScale, ry = r.y * mapScale;
  const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
  b.strokeStyle = '#ffcf5a'; b.lineWidth = 5; b.lineCap = 'round';
  b.beginPath(); b.moveTo(sx - rx * 11, sy - ry * 11); b.lineTo(sx + rx * 11, sy + ry * 11); b.stroke();
  // direction arrows along the route
  for (const frac of [0.22, 0.5, 0.76]) {
    const i = Math.round(frac * t.N), p = t.samples[i], tan = t.tan[i];
    const [ax, ay] = map(p.x, p.z);
    const tx = tan.x, ty = tan.y, nx = tan.y, ny = -tan.x;
    b.fillStyle = 'rgba(216,255,95,.72)';
    b.beginPath(); b.moveTo(ax + tx * 9, ay + ty * 9); b.lineTo(ax - tx * 6 + nx * 6, ay - ty * 6 + ny * 6); b.lineTo(ax - tx * 6 - nx * 6, ay - ty * 6 - ny * 6); b.closePath(); b.fill();
  }
  // pond hint
  const [px, py] = map(58, 17);
  b.fillStyle = 'rgba(80,200,190,.22)'; b.beginPath(); b.arc(px, py, 23 * mapScale, 0, TAU); b.fill();
}

function drawMinimap(h) {
  if (!mapBg) return;
  const cv = $('minimap'); if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 360, 360);
  ctx.drawImage(mapBg, 0, 0);
  for (const c of h.cars) {
    if (c.isPlayer) continue;
    const x = c.x * mapScale + mapOx, y = c.z * mapScale + mapOy;
    ctx.beginPath(); ctx.arc(x, y, 6.2, 0, TAU);
    ctx.fillStyle = c.color; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(4,15,11,.9)'; ctx.stroke();
  }
  const p = h.player, px = p.x * mapScale + mapOx, py = p.z * mapScale + mapOy;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  ctx.save();
  ctx.shadowColor = '#d8ff5f'; ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(px + fx * 15, py + fz * 15);
  ctx.lineTo(px - fx * 8 + rx * 8, py - fz * 8 + rz * 8);
  ctx.lineTo(px - fx * 3, py - fz * 3);
  ctx.lineTo(px - fx * 8 - rx * 8, py - fz * 8 - rz * 8);
  ctx.closePath();
  ctx.fillStyle = '#d8ff5f'; ctx.fill();
  ctx.shadowBlur = 0; ctx.lineWidth = 2.2; ctx.strokeStyle = '#04100c'; ctx.stroke();
  ctx.restore();
}

function updateHud(h) {
  if (state.mode !== 'race') return;
  setText(hudEls.pos, String(h.position));
  if (hudEls.lap.dataset.k !== String(h.lap)) {
    hudEls.lap.dataset.k = String(h.lap);
    hudEls.lap.textContent = `КОЛО ${h.lap} / ${h.laps}`;
    hudEls.lap.classList.toggle('final', h.lap >= h.laps);
  }
  setText(hudEls.timer, fmtTime(h.time));
  setText(hudEls.best, h.bestLap < Infinity ? `Найкраще коло: ${fmtTime(h.bestLap)}` : 'Найкраще коло: —');
  setText(hudEls.speed, String(h.speed));
  const dialRatio = clamp(h.speed / 112, 0, 1);
  hudEls.dial.style.strokeDashoffset = String(dialArcLen * (1 - dialRatio));
  hudEls.nitroFill.style.width = `${(clamp(h.nitro, 0, 1) * 100).toFixed(1)}%`;
  if (hudEls.nitroBtn) {
    hudEls.nitroBtn.classList.toggle('active', !!h.nitroActive);
    hudEls.nitroBtn.classList.toggle('empty', h.nitro <= 0.03);
    hudEls.nitroBtn.classList.toggle('ready', h.nitro > 0.35 && !h.nitroActive);
  }
  if (h.tower && h.tower.length) {
    const key = h.tower.map(t => `${t.pos}:${t.name}:${t.gap}`).join('|');
    if (key !== lastTowerKey) {
      lastTowerKey = key;
      hudEls.tower.innerHTML = h.tower.map(t =>
        `<div class="tower-row${t.isPlayer ? ' me' : ''}${t.done ? ' done' : ''}" style="--c:${t.color}"><span class="t-pos">${t.pos}</span><span class="t-name">${esc(t.name)}</span><span class="t-gap">${esc(t.gap)}</span></div>`
      ).join('');
    }
  }
  const now = performance.now();
  if (now - lastMapDraw > 66) { lastMapDraw = now; drawMinimap(h); }
}

// ---------------------------------------------------------------------------
// Input: keyboard + on-screen wheel / gas / brake / nitro
// ---------------------------------------------------------------------------
const keys = new Set();
const ctrl = { left: false, right: false, gas: false, brake: false, nitro: false };
function clearControls() {
  for (const k of Object.keys(ctrl)) ctrl[k] = false;
  document.querySelectorAll('.ctrl.pressed').forEach(b => b.classList.remove('pressed'));
  keys.clear();
}
function gatherInput() {
  if (state.mode !== 'race' || !race || race.paused) return { throttle: 0, brake: 0, steer: 0, nitro: false };
  const left = keys.has('arrowleft') || keys.has('a') || ctrl.left;
  const right = keys.has('arrowright') || keys.has('d') || ctrl.right;
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    throttle: (keys.has('arrowup') || keys.has('w') || ctrl.gas) ? 1 : 0,
    brake: (keys.has('arrowdown') || keys.has('s') || ctrl.brake) ? 1 : 0,
    nitro: keys.has(' ') || keys.has('shift') || ctrl.nitro,
  };
}

function bindControls() {
  document.querySelectorAll('[data-control]').forEach(btn => {
    const name = btn.dataset.control;
    const down = e => {
      e.preventDefault();
      audio.ensure();
      ctrl[name] = true; btn.classList.add('pressed');
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
    };
    const up = e => { ctrl[name] = false; btn.classList.remove('pressed'); };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  });
  window.addEventListener('blur', clearControls);
}

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (state.mode === 'select' && !state.busy) {
    if (k === 'arrowleft' || k === 'arrowright') {
      e.preventDefault();
      const meta = STEP_META[state.step], items = meta.items, cur = currentItem();
      const i = items.findIndex(it => it.id === cur.id);
      const next = items[(i + (k === 'arrowright' ? 1 : -1) + items.length) % items.length];
      pickItem(next.id);
    } else if (k === 'enter') {
      e.preventDefault(); onPrimary();
    }
    return;
  }
  if (state.mode === 'race' && race) {
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === 'escape' || k === 'p') { if (!e.repeat) { race.paused ? resumeRace() : pauseRace(); } return; }
    if (race.paused) return;
    if (k === 'r' && !e.repeat) { if (race.phase === 'racing') race.respawnPlayer(); return; }
    keys.add(k);
  }
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if ((k === 'shift' || k === ' ') && state.mode !== 'race') return;
});

// ---------------------------------------------------------------------------
// UI event bindings
// ---------------------------------------------------------------------------
function bindUI() {
  $('play-btn').addEventListener('click', enterSelect);
  $('primary-btn').addEventListener('click', onPrimary);
  hudEls.steps.querySelectorAll('li').forEach(li => {
    li.addEventListener('click', () => {
      if (state.mode !== 'select' || state.busy) return;
      const s = Number(li.dataset.step);
      audio.ensure(); audio.click();
      if (s >= 3) startRaceFlow(); else setStep(s);
    });
  });
  document.querySelectorAll('[data-sound]').forEach(btn => {
    btn.addEventListener('click', () => {
      audio.ensure();
      state.muted = !state.muted;
      audio.setMuted(state.muted);
      applySoundUI(); saveState();
      if (!state.muted) audio.click();
    });
  });
  $('pause-btn').addEventListener('click', pauseRace);
  $('resume-btn').addEventListener('click', resumeRace);
  $('pause-exit-btn').addEventListener('click', () => exitToGarage(0));
  $('reset-btn').addEventListener('click', () => { if (race && race.phase === 'racing' && state.mode === 'race') { audio.ensure(); race.respawnPlayer(); } });
  $('next-race-btn').addEventListener('click', () => {
    if (state.busy) return;
    audio.ensure(); audio.click();
    $('results').classList.add('hidden');
    $('pause').classList.add('hidden');
    if (!race) { startRaceFlow(); return; }
    state.mode = 'race';
    $('race-ui').classList.remove('hidden');
    clearControls();
    resetHud();
    showBanner('', 0);
    race.setPaused(false);
    audio.startEngine();
    race.start({ heroId: state.heroId, carId: state.carId, extraId: state.extraId });
  });
  $('garage-btn').addEventListener('click', () => { audio.ensure(); audio.click(); exitToGarage(0); });
  $('lili-buy-btn').addEventListener('click', () => {
    const car = CARS.find(c => c.id === resultBuyId);
    if (!car || state.owned.has(car.id)) return;
    audio.ensure();
    if (state.wallet < car.price) { audio.deny(); showToast(`Не вистачає $${car.price - state.wallet}`); return; }
    state.wallet -= car.price; state.owned.add(car.id); state.carId = car.id; saveState();
    updateWalletUI();
    setText($('res-balance'), `$${state.wallet}`);
    $('lili-buy-btn').hidden = true;
    audio.buy();
    showToast(`${car.name} відкрито! Наступний раунд — на ній.`, true);
  });
  bindControls();
  document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'race' && race && !race.paused && race.phase !== 'finished') pauseRace(); });
}

// ---------------------------------------------------------------------------
// Dial ticks + resize
// ---------------------------------------------------------------------------
function buildDialTicks() {
  const g = $('dial-ticks'); if (!g) return;
  const cx = 110, cy = 112.7, start = (154.5 * Math.PI) / 180, sweep = (231 * Math.PI) / 180;
  let html = '';
  for (let i = 0; i <= 12; i++) {
    const a = start + (sweep * i) / 12;
    const major = i % 3 === 0;
    const r1 = major ? 63 : 68, r2 = 77;
    html += `<line class="dial-tick" x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" stroke-width="${major ? 2.6 : 1.6}" opacity="${major ? 0.85 : 0.5}"/>`;
  }
  g.innerHTML = html;
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const mobile = w < 760;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.6 : 1.75));
  renderer.setSize(w, h, false);
  showcase.resize(w, h, mobile);
  if (race) race.setSize(w, h);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastFrame = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - lastFrame) / 1000; lastFrame = now;
  if (!(dt > 0)) dt = 0.016;
  if (dt > 0.06) dt = 0.06;
  const elapsed = now / 1000;

  if (bannerTime > 0 && state.mode === 'race' && race && !race.paused) {
    bannerTime -= dt;
    if (bannerTime <= 0) hudEls.banner.classList.remove('show');
  }

  if (state.mode === 'landing' || state.mode === 'select') {
    showcase.update(dt, elapsed);
    renderer.toneMappingExposure = 1.07;
    showcase.render();
    return;
  }

  if (!race) return;
  const input = gatherInput();
  race.update(dt, elapsed, input);
  renderer.toneMappingExposure = 1.0;
  renderer.setRenderTarget(null);
  renderer.render(race.scene, race.camera);

  const p = race.player;
  if (p) {
    const active = state.mode === 'race' && !race.paused && race.phase !== 'finished';
    audio.updateEngine({
      speed01: clamp(Math.abs(p.speed) / p.spec.baseTop, 0, 1.4),
      throttle: input.throttle, nitro: p.nitroActive, offroad: p.offroad, braking: input.brake, active,
    });
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  buildDialTicks();
  bindUI();
  applySoundUI();
  updateWalletUI();
  resize();

  // Showcase stage behind the landing screen
  showcase.show('car', 'red', true);

  // Wait for the display fonts so the number roundels & signs render crisply in thumbnails.
  try { await document.fonts.ready; } catch (e) {}
  await new Promise(r => setTimeout(r, 30));
  // First paint of the landing stage while thumbnails are generated.
  showcase.update(0.016, 0);
  showcase.render();
  try { makeThumbs(); } catch (err) { console.warn('Thumbnail generation failed', err); }

  dialArcLen = hudEls.dial.getTotalLength() || 330.7;
  hudEls.dial.setAttribute('stroke-dasharray', String(dialArcLen));
  hudEls.dial.style.strokeDashoffset = String(dialArcLen);

  // Prepare the first selection screen data (hidden until Play).
  renderSelection();

  lastFrame = performance.now();
  requestAnimationFrame(loop);
  requestAnimationFrame(() => requestAnimationFrame(() => { $('loading').classList.add('done'); }));
}

boot().catch(err => {
  console.error(err);
  const span = $('loading') && $('loading').querySelector('span');
  if (span) span.textContent = 'ПОМИЛКА ЗАВАНТАЖЕННЯ. ОНОВИ СТОРІНКУ';
});

// Small debugging surface for automated checks (not shown to players).
window.__jungleRally = {
  get state() { return state; },
  get race() { return race; },
  get audio() { return audio; },
};
