// data.js — every balance table in Starfall Banner: terrain rules, hero
// classes, enemy kinds, skills, the five campaign maps, level-up boons and
// war-council choices. Engine and AI read these tables; nothing numeric is
// hard-coded elsewhere, so tuning a fight means editing this file only.

export const BOARD_W = 12;
export const BOARD_H = 8;

// Terrain: move = movement points to enter (99 = impassable), evade = bonus
// dodge %, def = flat damage soaked, range = bonus max range for ranged
// units standing here, heal = HP restored at the start of the unit's turn.
export const TERRAIN = {
  '.': { name: 'Meadow', move: 1, evade: 0, def: 0, range: 0, heal: 0, note: 'Open ground' },
  '=': { name: 'Road', move: 1, evade: -5, def: 0, range: 0, heal: 0, note: 'Swift but exposed: -5 evade' },
  'F': { name: 'Forest', move: 2, evade: 20, def: 1, range: 0, heal: 0, note: '+20 evade, +1 def' },
  'H': { name: 'Hill', move: 2, evade: 10, def: 1, range: 1, heal: 0, note: '+10 evade, +1 def, +1 range' },
  'R': { name: 'River', move: 99, evade: 0, def: 0, range: 0, heal: 0, note: 'Impassable — use the bridge' },
  'B': { name: 'Bridge', move: 1, evade: 0, def: 0, range: 0, heal: 0, note: 'The only way across' },
  'T': { name: 'Fort', move: 1, evade: 15, def: 2, range: 0, heal: 6, note: '+15 evade, +2 def, heals 6' },
  '*': { name: 'Banner', move: 1, evade: 10, def: 1, range: 0, heal: 0, note: 'Seize this tile to win' },
};

// Hero classes. range is [min, max] Manhattan distance. skill names the
// entry in SKILLS. crit is base crit %. acc is added to the 88 base hit.
export const HERO_CLASSES = {
  knight: {
    title: 'Banner Knight', name: 'Ser Branna', hp: 36, atk: 11, def: 5, spd: 6,
    mov: 4, range: [1, 1], crit: 10, acc: 6, skill: 'rally',
    colors: { main: '#e8b64c', dark: '#8a5a1d', accent: '#b33a3a', cloth: '#f3e2b8' },
    blurb: 'Shield wall. Adjacent allies gain +10 hit from her banner aura.',
  },
  ranger: {
    title: 'Longbow Ranger', name: 'Tamsin Vale', hp: 25, atk: 10, def: 2, spd: 9,
    mov: 5, range: [2, 3], crit: 18, acc: 10, skill: 'volley',
    colors: { main: '#4f9e57', dark: '#26532e', accent: '#d9c27a', cloth: '#dce8c8' },
    blurb: 'Deadly at 2–3 tiles. Hills stretch her reach to 4.',
  },
  mage: {
    title: 'Storm Mage', name: 'Orin Ashveil', hp: 23, atk: 12, def: 1, spd: 7,
    mov: 4, range: [1, 2], crit: 14, acc: 4, skill: 'chain',
    colors: { main: '#6a5acd', dark: '#352a6e', accent: '#7fe3ff', cloth: '#cfc6ff' },
    blurb: 'Chain lightning arcs through a cross of tiles.',
  },
  cleric: {
    title: 'Dawn Cleric', name: 'Sister Mira', hp: 27, atk: 8, def: 3, spd: 8,
    mov: 4, range: [1, 2], crit: 6, acc: 8, skill: 'mend',
    colors: { main: '#f2ead8', dark: '#b08a3e', accent: '#ffb347', cloth: '#fff7e6' },
    blurb: 'Mends wounds and purges poison. Her light still stings.',
  },
  rogue: {
    title: 'Shadow Rogue', name: 'Kett', hp: 26, atk: 11, def: 2, spd: 11,
    mov: 6, range: [1, 1], crit: 26, acc: 8, skill: 'venom',
    colors: { main: '#3d4457', dark: '#1c2029', accent: '#9fe870', cloth: '#8b93a7' },
    blurb: 'Flanked targets take +25 crit. His blade carries venom.',
  },
  engineer: {
    title: 'Siege Engineer', name: 'Pell Cogwright', hp: 28, atk: 10, def: 3, spd: 5,
    mov: 4, range: [2, 3], crit: 10, acc: 6, skill: 'mortar',
    colors: { main: '#c96f2e', dark: '#6e3a14', accent: '#ffd166', cloth: '#e8d3ae' },
    blurb: 'Mortar shells splash a cross and knock survivors back.',
  },
};

export const HERO_ORDER = ['knight', 'ranger', 'mage', 'cleric', 'rogue', 'engineer'];

// Enemy kinds. The Hollow Standard is the campaign boss: at half health it
// unfurls its banner (phase II: +3 atk, +2 spd, starfall skill unlocked).
export const ENEMY_KINDS = {
  husk: {
    title: 'Ash Husk', hp: 20, atk: 8, def: 1, spd: 5, mov: 4, range: [1, 1],
    crit: 5, acc: 0, skill: null, xp: 34,
    colors: { main: '#7a6a58', dark: '#453a2e', accent: '#ff9a3c', cloth: '#a08b6d' },
  },
  spearman: {
    title: 'Pike Revenant', hp: 24, atk: 9, def: 3, spd: 6, mov: 4, range: [1, 2],
    crit: 8, acc: 4, skill: null, xp: 42,
    colors: { main: '#5d6b7a', dark: '#2e3844', accent: '#c7d3e0', cloth: '#93a5b8' },
  },
  archer: {
    title: 'Grave Archer', hp: 19, atk: 9, def: 1, spd: 8, mov: 5, range: [2, 3],
    crit: 14, acc: 8, skill: null, xp: 42,
    colors: { main: '#4a5d3a', dark: '#26331d', accent: '#e0e6b8', cloth: '#7d8f66' },
  },
  cultist: {
    title: 'Void Cultist', hp: 20, atk: 11, def: 1, spd: 7, mov: 4, range: [1, 2],
    crit: 12, acc: 4, skill: 'hex', xp: 50,
    colors: { main: '#5e2a6e', dark: '#2c1238', accent: '#ff5fa2', cloth: '#9a6ab0' },
  },
  brute: {
    title: 'Cinder Brute', hp: 40, atk: 12, def: 4, spd: 4, mov: 3, range: [1, 1],
    crit: 8, acc: 0, skill: 'slam', xp: 64,
    colors: { main: '#8a3b2e', dark: '#4a1e16', accent: '#ffb03a', cloth: '#c07a5a' },
  },
  wraith: {
    title: 'Mist Wraith', hp: 18, atk: 10, def: 0, spd: 12, mov: 6, range: [1, 1],
    crit: 20, acc: 10, skill: 'venom', xp: 56,
    colors: { main: '#9fd8e8', dark: '#4a7a8c', accent: '#e8fbff', cloth: '#cfeef7' },
  },
  boss: {
    title: 'Vex, the Hollow Standard', hp: 72, atk: 13, def: 5, spd: 7, mov: 4,
    range: [1, 2], crit: 14, acc: 8, skill: 'starfall', xp: 220, boss: true,
    colors: { main: '#2b2135', dark: '#120d18', accent: '#ffcf5c', cloth: '#6e5a8c' },
  },
};

// Skills. shape: 'self-aura' | 'line' | 'cross' | 'single' | 'heal'.
// power is added to atk for damage skills; heal is flat HP restored.
export const SKILLS = {
  rally: {
    name: 'Rally Banner', cd: 3, shape: 'self-aura', range: [0, 0],
    text: 'Adjacent allies gain a shield (soak 8) and +2 atk for 2 rounds.',
  },
  volley: {
    name: 'Piercing Volley', cd: 3, shape: 'line', range: [2, 4], power: 3,
    text: 'A shot that pierces every enemy in a straight line, atk+3.',
  },
  chain: {
    name: 'Chain Lightning', cd: 3, shape: 'cross', range: [1, 3], power: 2,
    text: 'Lightning strikes a cross of tiles, atk+2, 35% to stun.',
  },
  mend: {
    name: 'Dawn Mend', cd: 2, shape: 'heal', range: [0, 3], heal: 16,
    text: 'Restore 16 HP to an ally and purge poison.',
  },
  venom: {
    name: 'Venom Strike', cd: 2, shape: 'single', range: [1, 1], power: 2,
    text: 'Atk+2 and poison: 5 damage at each turn start, 3 rounds.',
  },
  mortar: {
    name: 'Mortar Shell', cd: 3, shape: 'cross', range: [2, 4], power: 3,
    text: 'Splash a cross of tiles, atk+3, survivors knocked back 1.',
  },
  hex: {
    name: 'Void Hex', cd: 3, shape: 'single', range: [1, 3], power: 1,
    text: 'Atk+1 and poison the target.',
  },
  slam: {
    name: 'Cinder Slam', cd: 3, shape: 'single', range: [1, 1], power: 4,
    text: 'Atk+4 and knock the target back 1 tile.',
  },
  starfall: {
    name: 'Starfall Ruin', cd: 3, shape: 'cross', range: [1, 4], power: 4,
    text: 'A fallen star bursts over a cross of tiles, atk+4.',
  },
};

// The five campaign battles. Maps are 12x8 strings of terrain chars.
// heroes/enemies are [kind, x, y]. objective: rout | boss | seize | survive.
export const LEVELS = [
  {
    name: 'I. Ember Ford', objective: 'rout', rounds: 0,
    story: 'Ash husks hold the ford. Break them and cross.',
    map: [
      '....FF......',
      '..F....HH...',
      '.....RR..F..',
      '.==..RR==...',
      '==...BB...T.',
      '.F...RR.....',
      '....FRR..H..',
      '..H..RR.....',
    ],
    heroes: [['knight', 1, 3], ['ranger', 0, 2], ['mage', 1, 5], ['cleric', 0, 4], ['rogue', 2, 4], ['engineer', 0, 6]],
    enemies: [['husk', 8, 3], ['husk', 9, 4], ['archer', 10, 2], ['spearman', 8, 5], ['cultist', 10, 5], ['husk', 7, 4]],
  },
  {
    name: 'II. The Sunken Road', objective: 'seize', rounds: 0,
    story: 'Raise the dawn banner on the old milestone before the mist closes.',
    map: [
      '..FF....FF..',
      '.F...HH...F.',
      '....H..H....',
      '============',
      '==..F..F**==',
      '....H..H....',
      '.F...TT...F.',
      '..FF....FF..',
    ],
    heroes: [['knight', 1, 3], ['ranger', 0, 2], ['mage', 1, 5], ['cleric', 0, 4], ['rogue', 2, 4], ['engineer', 0, 6]],
    enemies: [['spearman', 8, 3], ['archer', 10, 1], ['husk', 9, 4], ['wraith', 7, 5], ['cultist', 10, 6], ['brute', 9, 3], ['husk', 8, 6]],
  },
  {
    name: 'III. Fort Cindershade', objective: 'survive', rounds: 6,
    story: 'Hold the fort for 6 rounds while the beacon is lit.',
    map: [
      '..F......F..',
      '....HHHH....',
      '.F..T..T..F.',
      '....T..T....',
      '..==....==..',
      '.F...FF...F.',
      '....F..F....',
      '..H......H..',
    ],
    heroes: [['knight', 5, 3], ['ranger', 4, 2], ['mage', 7, 3], ['cleric', 6, 3], ['rogue', 5, 5], ['engineer', 7, 2]],
    enemies: [['husk', 1, 1], ['husk', 10, 1], ['archer', 0, 3], ['archer', 11, 3], ['spearman', 2, 6], ['spearman', 9, 6], ['cultist', 5, 0], ['brute', 6, 7]],
  },
  {
    name: 'IV. Mistwood Ambush', objective: 'rout', rounds: 0,
    story: 'Wraiths nest in the mistwood. Forest cover cuts both ways.',
    map: [
      'FF..F..F..FF',
      'F.FF....FF.F',
      '..F..HH..F..',
      '.F..H..H..F.',
      '.F..H..H..F.',
      '..F..TT..F..',
      'F.FF....FF.F',
      'FF..F..F..FF',
    ],
    heroes: [['knight', 5, 6], ['ranger', 4, 7], ['mage', 6, 6], ['cleric', 5, 7], ['rogue', 7, 6], ['engineer', 6, 7]],
    enemies: [['wraith', 2, 2], ['wraith', 9, 2], ['wraith', 5, 1], ['archer', 1, 4], ['archer', 10, 4], ['cultist', 6, 0], ['brute', 6, 3], ['husk', 3, 0]],
  },
  {
    name: 'V. The Hollow Standard', objective: 'boss', rounds: 0,
    story: 'Vex carries a banner woven from fallen stars. Bring it down.',
    map: [
      '...F....F...',
      '..H..TT..H..',
      '....F..F....',
      '.==..**..==.',
      '==...**...==',
      '....F..F....',
      '..H..TT..H..',
      '...F....F...',
    ],
    heroes: [['knight', 1, 3], ['ranger', 0, 2], ['mage', 1, 5], ['cleric', 0, 4], ['rogue', 2, 4], ['engineer', 0, 6]],
    enemies: [['boss', 9, 3], ['brute', 8, 4], ['cultist', 10, 2], ['cultist', 10, 5], ['spearman', 8, 2], ['wraith', 7, 5], ['archer', 11, 4]],
  },
];

export const OBJECTIVE_TEXT = {
  rout: 'Rout the enemy force',
  boss: 'Defeat Vex, the Hollow Standard',
  seize: 'Seize the banner tile',
  survive: 'Survive the assault',
};

// Level-up: pick one of three boons (drawn without replacement).
export const LEVELUP_BOONS = [
  { id: 'might', name: 'Starforged Might', text: '+2 attack, permanently', apply: (u) => { u.atk += 2; } },
  { id: 'vigor', name: 'Dawn Vigor', text: '+8 max HP and heal 8', apply: (u) => { u.maxHp += 8; u.hp = Math.min(u.maxHp, u.hp + 8); } },
  { id: 'ward', name: 'Banner Ward', text: '+2 defense, permanently', apply: (u) => { u.def += 2; } },
  { id: 'swift', name: 'Comet Stride', text: '+1 move and +2 speed', apply: (u) => { u.mov += 1; u.spd += 2; } },
  { id: 'keen', name: 'Keen Eye', text: '+10 crit and +6 accuracy', apply: (u) => { u.crit += 10; u.acc += 6; } },
];

// Between battles the war council offers one of three preparations.
export const COUNCIL_CHOICES = [
  { id: 'forge', name: 'Field Forge', text: 'Every hero gains +1 attack for the rest of the campaign.', icon: '⚒' },
  { id: 'hospital', name: 'Dawn Hospital', text: 'Heal the whole company to full and purge all wounds.', icon: '✚' },
  { id: 'drill', name: 'Banner Drill', text: 'Every hero gains +1 defense and +1 speed.', icon: '⚑' },
];

export const ENEMY_NAMES = [
  'Ghor', 'Vane', 'Orr', 'Liss', 'Thren', 'Ivo',
  'Sella', 'Mara', 'Pell', 'Jona', 'Bram', 'Hessa',
];
