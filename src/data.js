/** Shared game content: heroes, cars, extras, rivals and prizes. */

export const INITIAL_WALLET = 455;
export const TOTAL_LAPS = 2;
export const LILI_PRICE = 500;

export const HEROES = [
  {
    id: 'ron', name: 'Ron', role: 'Майстер риби', tintA: 'rgba(52,116,255,.32)', tintB: 'rgba(22,72,132,.62)',
    desc: 'Важкий, спокійний і впертий. Синій бушлат із риб’ячою лускою та шалений досвід у сельві.',
    stats: [
      { label: 'ВАГА', value: '92', unit: 'кг', bar: 0.92 },
      { label: 'СИЛА', value: '9', unit: '/10', bar: 0.9 },
      { label: 'КЕРУВАННЯ', value: '6', unit: '/10', bar: 0.6 },
    ],
    chips: ['Синій бушлат', 'Риб’яча луска', 'Важкий корпус'],
    perk: 'Важкий корпус: у контактах втрачає менше швидкості.',
    mods: { mass: 1.2, speed: 0.985, accel: 0.97, turn: 0.98, grip: 1.02, bumpLoss: 0.55 },
  },
  {
    id: 'ira', name: 'Ira', role: 'Королева сельви', tintA: 'rgba(255,208,90,.32)', tintB: 'rgba(48,128,80,.6)',
    desc: 'Білявка в короні, зеленій сорочці та джинсах. Легка, стрімка й народжена для швидких поворотів.',
    stats: [
      { label: 'ВАГА', value: '58', unit: 'кг', bar: 0.58 },
      { label: 'СИЛА', value: '6', unit: '/10', bar: 0.6 },
      { label: 'КЕРУВАННЯ', value: '9', unit: '/10', bar: 0.9 },
    ],
    chips: ['Золота корона', 'Зелена сорочка', 'Джинси'],
    perk: 'Легка хода: швидший розгін і гостріше кермо.',
    mods: { mass: 0.9, speed: 1.03, accel: 1.07, turn: 1.06, grip: 1.0, bumpLoss: 1.05 },
  },
];

export const CARS = [
  {
    id: 'red', name: 'Red-Rud', role: 'Крихітний шибайголова', tintA: 'rgba(255,90,70,.3)', tintB: 'rgba(58,68,76,.62)',
    desc: 'Маленьке сіро-червоне авто з черепами на капоті й бампері. 73 км/год чистого бешкету.',
    price: 0, topSpeed: 73, accelTime: 7.4, handling: 7.8,
    chips: ['Черепи на капоті', 'Черепи на бампері', 'Максимум 73 км/год'],
    color: '#b92d26',
  },
  {
    id: 'arat', name: 'Arat', role: 'Чорний джип-легенда', tintA: 'rgba(232,232,240,.24)', tintB: 'rgba(38,42,52,.7)',
    desc: 'Чорний джип із білими полосами, великою кабіною та злими LED-фарами, як у GTA 5. Коштує $450.',
    price: 450, topSpeed: 80, accelTime: 7.8, handling: 7.3,
    chips: ['Чорний джип із полосами', 'Велика кабіна'],
    color: '#e6e9ee',
  },
  {
    id: 'lili', name: 'Li-Li', role: 'Фіолетова мрія', tintA: 'rgba(177,120,255,.4)', tintB: 'rgba(92,40,140,.66)',
    desc: 'Фіолетовий кабріолет, усипаний живими фіалками. Найшвидша машина гаража — за $500.',
    price: LILI_PRICE, topSpeed: 86, accelTime: 6.1, handling: 7.6,
    chips: ['Фіолетовий кабріолет', 'Живі фіалки', 'Максимум 86 км/год'],
    color: '#a77bff',
  },
];

export const EXTRAS = [
  {
    id: 'nitro', name: 'Нектар N₂O', role: 'Нітро-балон', tintA: 'rgba(80,225,255,.32)', tintB: 'rgba(16,82,104,.62)',
    desc: 'Блакитний балон турбо-нектару. Більше нітро, довший ривок і швидше відновлення.',
    stats: [
      { label: 'ЗАПАС НІТРО', value: '+35', unit: '%', bar: 0.85 },
      { label: 'ПОТУЖНІСТЬ', value: '+15', unit: '%', bar: 0.72 },
      { label: 'ВІДНОВЛЕННЯ', value: '+10', unit: '%', bar: 0.62 },
    ],
    chips: ['Турбо-балон', 'Довгий ривок'],
    perk: 'Нітро: +35% запасу, +15% потужності, швидше відновлення.',
    mods: { nitroCap: 1.35, nitroPower: 1.15, nitroRegen: 1.1 }, aura: '#7ce8ff',
  },
  {
    id: 'jaguar', name: 'Ягуар', role: 'Дух швидкості', tintA: 'rgba(255,208,90,.36)', tintB: 'rgba(86,66,20,.6)',
    desc: 'Золоті кігті ягуара на нефритовій підставці. Додають максимальну швидкість і різкий розгін.',
    stats: [
      { label: 'ШВИДКІСТЬ', value: '+6', unit: '%', bar: 0.8 },
      { label: 'РОЗГІН', value: '+8', unit: '%', bar: 0.74 },
      { label: 'НІТРО', value: '−10', unit: '%', bar: 0.42 },
    ],
    chips: ['Золоті кігті', 'Нефритова підставка'],
    perk: 'Ягуар: +6% швидкості, +8% розгону, але нітро відновлюється повільніше.',
    mods: { speed: 1.06, accel: 1.08, nitroRegen: 0.9 }, aura: '#ffcf5a',
  },
  {
    id: 'totem', name: 'Тотем', role: 'Оберіг джунглів', tintA: 'rgba(64,220,170,.32)', tintB: 'rgba(40,72,32,.62)',
    desc: 'Різьблений дерев’яний тотем-охоронець. Тримає машину на мокрій грязюці й гострих поворотах.',
    stats: [
      { label: 'КЕРУВАННЯ', value: '+12', unit: '%', bar: 0.8 },
      { label: 'ЗЧЕПЛЕННЯ', value: '+15', unit: '%', bar: 0.86 },
      { label: 'БЕЗДОРІЖЖЯ', value: '−28', unit: '%', bar: 0.68 },
    ],
    chips: ['Різьблений тотем', 'Золоті бубонці'],
    perk: 'Тотем: краще кермо й зчеплення, менший штраф поза трасою.',
    mods: { turn: 1.12, grip: 1.15, offroad: 0.72, mass: 1.06 }, aura: '#45e0b0',
  },
];

export const RIVALS = [
  {
    name: 'Кай', team: 'Тигровий патруль', car: 'red', number: 27, driver: 'ron',
    palette: { main: '#3e6f5c', accent: '#e0a73c', trim: '#f5ecd4', rim: '#d5d8d2' }, color: '#e0a73c', pace: 0.9, corner: 0.88, lane: -1.9,
  },
  {
    name: 'Ніа', team: 'Вогняні ліани', car: 'red', number: 12, driver: 'ira',
    palette: { main: '#d06a28', accent: '#251d1b', trim: '#fff0d0', rim: '#e7d8be' }, color: '#ff7a3c', pace: 0.87, corner: 0.9, lane: 1.7,
  },
  {
    name: 'Борнео', team: 'Смарагдовий клуб', car: 'lili', number: 5, driver: 'ron',
    palette: { paint: '#178a63', dark: '#0c5740', accent: '#f4dfa4', seat: '#f1e2c2', seatTrim: '#178a63', rim: '#f0e8d8', numberBg: '#f1e2c2', numberFg: '#0c5740' }, color: '#2fd095', pace: 0.93, corner: 0.85, lane: 0.4,
  },
  {
    name: 'Зара', team: 'Багряна зграя', car: 'lili', number: 44, driver: 'ira',
    palette: { paint: '#c22d4c', dark: '#7a1430', accent: '#ffe2c4', seat: '#f7e7d5', seatTrim: '#c22d4c', rim: '#f3e9dc', numberBg: '#ffe2c4', numberFg: '#7a1430' }, color: '#ff4b70', pace: 0.9, corner: 0.86, lane: -0.6,
  },
  {
    name: 'Тіко', team: 'Піщані тіні', car: 'red', number: 8, driver: 'ira',
    palette: { main: '#c9b280', accent: '#1a8f9a', trim: '#fff7e2', rim: '#dad6c6' }, color: '#54d7e2', pace: 0.85, corner: 0.86, lane: 2.2,
  },
];

export const PRIZES = [
  { base: 42, bonus: 13 },
  { base: 34, bonus: 10 },
  { base: 26, bonus: 8 },
  { base: 19, bonus: 6 },
  { base: 12, bonus: 5 },
  { base: 10, bonus: 0 },
];
export const PRIZE_TOTALS = PRIZES.map(p => p.base + p.bonus);
