// engine.js — the tactics simulation: seeded RNG, battle setup, Dijkstra
// movement over terrain costs, attack forecasts (hit / damage / crit /
// counter with terrain reasons), combat and skill resolution, status ticks,
// experience and win/lose checks. Pure logic: it returns event objects and
// never touches the canvas, so the bot and the UI share one ruleset.

import {
  BOARD_W, BOARD_H, TERRAIN, HERO_CLASSES, ENEMY_KINDS, SKILLS,
  LEVELS, OBJECTIVE_TEXT, ENEMY_NAMES,
} from './data.js';

// Deterministic RNG (mulberry32) so ?seed= and bot runs are reproducible.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

let nextUnitId = 1;

export function makeHeroUnit(cls, x, y, saved) {
  const base = HERO_CLASSES[cls];
  const u = {
    id: nextUnitId++, side: 'hero', cls, title: base.title, name: base.name,
    x, y, rx: x, ry: y, hp: base.hp, maxHp: base.hp, atk: base.atk,
    def: base.def, spd: base.spd, mov: base.mov, range: [...base.range],
    crit: base.crit, acc: base.acc, skill: base.skill, colors: base.colors,
    level: 1, xp: 0, cd: 0, alive: true, acted: false, moved: false,
    statuses: { poison: 0, stun: 0, shield: 0, rally: 0 },
    lunge: null, flash: 0, isBoss: false, phase: 1, xpValue: 0,
  };
  if (saved) Object.assign(u, saved, { x, y, rx: x, ry: y, alive: true, acted: false, moved: false, cd: 0, lunge: null, flash: 0 });
  if (u.hp <= 0) u.hp = Math.ceil(u.maxHp * 0.5); // wounded heroes return at half
  return u;
}

export function makeEnemyUnit(kind, x, y, name, scale = 1, level = 2) {
  const base = ENEMY_KINDS[kind];
  const hp = Math.round(base.hp * scale);
  return {
    id: nextUnitId++, side: 'enemy', cls: kind, title: base.title,
    name: name || base.title, x, y, rx: x, ry: y, hp, maxHp: hp,
    atk: base.atk + Math.floor((scale - 1) * 4), def: base.def, spd: base.spd,
    mov: base.mov, range: [...base.range], crit: base.crit, acc: base.acc,
    skill: base.skill, colors: base.colors, level: base.boss ? 6 : level,
    xp: 0, cd: kind === 'boss' ? 2 : 1, alive: true, acted: false, moved: false,
    statuses: { poison: 0, stun: 0, shield: 0, rally: 0 },
    lunge: null, flash: 0, isBoss: !!base.boss, phase: 1, xpValue: base.xp,
  };
}

// Build a battle from a campaign level definition (or a generated one with
// the same shape for skirmish / endless).
export function makeBattle(levelDef, roster, rng, opts = {}) {
  const grid = levelDef.map.map((row) => row.split(''));
  const units = [];
  for (const [cls, x, y] of levelDef.heroes) {
    const saved = roster ? roster[cls] : null;
    units.push(makeHeroUnit(cls, x, y, saved));
  }
  let nameIdx = Math.floor(rng() * ENEMY_NAMES.length);
  for (const [kind, x, y] of levelDef.enemies) {
    units.push(makeEnemyUnit(kind, x, y, kind === 'boss' ? 'Vex' : ENEMY_NAMES[nameIdx++ % ENEMY_NAMES.length], opts.enemyScale || 1, opts.enemyLevel || 2));
  }
  const bannerTiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    if (grid[y][x] === '*') bannerTiles.push({ x, y });
  }
  const battle = {
    grid, units, bannerTiles, round: 1, qIndex: 0, queue: [],
    objective: {
      type: levelDef.objective, rounds: levelDef.rounds || 0,
      text: OBJECTIVE_TEXT[levelDef.objective] +
        (levelDef.objective === 'survive' ? ` — ${levelDef.rounds} rounds` : ''),
    },
    levelName: levelDef.name, story: levelDef.story || '',
    over: false, result: null, log: [], kills: 0, damageDealt: 0,
    wave: opts.wave || 0,
  };
  rebuildQueue(battle);
  return battle;
}

// Initiative: every living unit acts once per round, fastest first.
// Heroes win ties so the player usually opens the round.
export function rebuildQueue(battle) {
  battle.queue = battle.units
    .filter((u) => u.alive)
    .sort((a, b) => (b.spd - a.spd) || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1))
    .map((u) => u.id);
  battle.qIndex = 0;
  for (const u of battle.units) { u.acted = false; u.moved = false; }
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function activeUnit(battle) {
  while (battle.qIndex < battle.queue.length) {
    const u = unitById(battle, battle.queue[battle.qIndex]);
    if (u && u.alive) return u;
    battle.qIndex++;
  }
  return null;
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function terrainAt(battle, x, y) {
  return TERRAIN[battle.grid[y][x]] || TERRAIN['.'];
}

// Dijkstra over terrain move costs. Allies can be passed through, enemies
// block, nobody may stop on an occupied tile. Returns Map key -> {x,y,cost,path}.
export function reachableTiles(battle, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const t = terrainAt(battle, nx, ny);
      if (t.move >= 99) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + t.move;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(k, node);
      frontier.push(node);
    }
  }
  // Cannot stop on any occupied tile (including allies); start tile stays.
  for (const [k, node] of [...best]) {
    const occ = unitAt(battle, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

// Effective [min,max] range: hills extend ranged units by the terrain bonus.
export function effectiveRange(battle, unit) {
  const [lo, hi] = unit.range;
  const bonus = hi > 1 ? terrainAt(battle, unit.x, unit.y).range : 0;
  return [lo, hi + bonus];
}

export function tilesInRangeFrom(battle, unit, fromX, fromY, rangeOverride) {
  const [lo, hi] = rangeOverride || effectiveRange(battle, unit);
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    const d = Math.abs(x - fromX) + Math.abs(y - fromY);
    if (d >= lo && d <= hi) tiles.push({ x, y });
  }
  return tiles;
}

function flankedBy(battle, attacker, defender) {
  // A defender with another of the attacker's allies beside it is flanked.
  return battle.units.some((u) =>
    u.alive && u.side === attacker.side && u.id !== attacker.id &&
    manhattan(u, defender) === 1);
}

function bannerAuraBonus(battle, unit) {
  if (unit.side !== 'hero' || unit.cls === 'knight') return 0;
  const knight = battle.units.find((u) => u.alive && u.cls === 'knight');
  return knight && manhattan(knight, unit) === 1 ? 10 : 0;
}

// The forecast panel and the resolver share this math, so the numbers the
// player reads are the numbers the dice use. reasons[] explains modifiers
// in plain words ("Forest +20 evade") for the preview and miss feedback.
export function forecastAttack(battle, attacker, defender, powerBonus = 0) {
  const t = terrainAt(battle, defender.x, defender.y);
  const rallyAtk = attacker.statuses.rally > 0 ? 2 : 0;
  const flank = flankedBy(battle, attacker, defender);
  const aura = bannerAuraBonus(battle, attacker);
  const hit = Math.max(5, Math.min(100,
    88 + attacker.acc + aura + (flank ? 10 : 0) - t.evade -
    (defender.cls === 'wraith' ? 12 : 0)));
  const dmg = Math.max(1, attacker.atk + rallyAtk + powerBonus - defender.def - t.def);
  const crit = Math.min(80, attacker.crit + (flank ? 25 : 0) +
    (attacker.cls === 'rogue' && flank ? 10 : 0));
  const reasons = [];
  if (t.evade) reasons.push(`${t.name} ${t.evade > 0 ? '+' : ''}${t.evade} evade`);
  if (t.def) reasons.push(`${t.name} +${t.def} def`);
  if (flank) reasons.push('Flanked: +10 hit, +25 crit');
  if (aura) reasons.push('Banner aura: +10 hit');
  if (defender.cls === 'wraith') reasons.push('Mist form: +12 evade');
  if (defender.statuses.shield > 0) reasons.push(`Shield soaks ${defender.statuses.shield}`);

  let counter = null;
  const [clo, chi] = effectiveRange(battle, defender);
  const dist = manhattan(attacker, defender);
  if (defender.alive && dist >= clo && dist <= chi && powerBonus === 0) {
    const at = terrainAt(battle, attacker.x, attacker.y);
    counter = {
      hit: Math.max(5, Math.min(100, 88 + defender.acc - at.evade)),
      dmg: Math.max(1, defender.atk - attacker.def - at.def),
      crit: defender.crit,
    };
  }
  return { hit, dmg, crit, counter, reasons, lethal: dmg >= defender.hp + defender.statuses.shield };
}

function applyDamage(battle, target, amount, events, source) {
  let remaining = amount;
  if (target.statuses.shield > 0) {
    const soaked = Math.min(target.statuses.shield, remaining);
    target.statuses.shield -= soaked;
    remaining -= soaked;
    if (soaked > 0) events.push({ type: 'shield', unit: target, amount: soaked });
  }
  target.hp -= remaining;
  target.flash = 1;
  if (source && source.side === 'hero') battle.damageDealt += remaining;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    events.push({ type: 'death', unit: target });
    if (target.side === 'enemy') battle.kills++;
    if (source && source.side === 'hero') gainXp(battle, source, target.xpValue || 30, events);
  }
  return remaining;
}

export function gainXp(battle, unit, amount, events) {
  if (unit.side !== 'hero' || !unit.alive) return;
  unit.xp += amount;
  while (unit.xp >= 100) {
    unit.xp -= 100;
    unit.level++;
    unit.maxHp += 3;
    unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    unit.atk += 1;
    events.push({ type: 'levelup', unit });
  }
}

// Resolve one attack (and the counterattack, if any). Returns events for
// floaters / sound / log. Miss events carry the terrain reason so the UI
// can say WHY: "MISS — forest cover".
export function resolveAttack(battle, attacker, defender, rng, opts = {}) {
  const events = [];
  const f = forecastAttack(battle, attacker, defender, opts.powerBonus || 0);
  const roll = rng() * 100;
  attacker.lunge = { dx: Math.sign(defender.x - attacker.x), dy: Math.sign(defender.y - attacker.y), t: 0 };
  if (roll > f.hit) {
    const t = terrainAt(battle, defender.x, defender.y);
    const reason = t.evade >= 15 ? `${t.name.toLowerCase()} cover`
      : defender.cls === 'wraith' ? 'mist form' : 'dodged';
    events.push({ type: 'miss', attacker, defender, reason });
    battle.log.push(`${attacker.name} missed ${defender.name} (${reason}).`);
  } else {
    const isCrit = rng() * 100 < f.crit;
    const dmg = isCrit ? Math.round(f.dmg * 1.6) : f.dmg;
    const dealt = applyDamage(battle, defender, dmg, events, attacker);
    events.push({ type: isCrit ? 'crit' : 'hit', attacker, defender, amount: dealt });
    battle.log.push(`${attacker.name} hit ${defender.name} for ${dealt}${isCrit ? ' (crit)' : ''}.`);
    if (opts.poison && defender.alive) {
      defender.statuses.poison = Math.max(defender.statuses.poison, 3);
      events.push({ type: 'status', unit: defender, status: 'poison' });
    }
    if (opts.knockback && defender.alive) knockback(battle, attacker, defender, events);
    if (opts.stunChance && defender.alive && rng() < opts.stunChance) {
      defender.statuses.stun = 1;
      events.push({ type: 'status', unit: defender, status: 'stun' });
    }
  }
  // Counterattack: only for plain attacks, only if the defender survived
  // and the attacker stands inside the defender's range.
  if (!opts.noCounter && defender.alive && f.counter && attacker.alive) {
    const croll = rng() * 100;
    defender.lunge = { dx: Math.sign(attacker.x - defender.x), dy: Math.sign(attacker.y - defender.y), t: 0 };
    if (croll > f.counter.hit) {
      events.push({ type: 'miss', attacker: defender, defender: attacker, reason: 'counter dodged' });
    } else {
      const isCrit = rng() * 100 < f.counter.crit;
      const dmg = isCrit ? Math.round(f.counter.dmg * 1.6) : f.counter.dmg;
      const dealt = applyDamage(battle, attacker, dmg, events, defender);
      events.push({ type: isCrit ? 'crit' : 'hit', attacker: defender, defender: attacker, amount: dealt, counter: true });
      battle.log.push(`${defender.name} countered for ${dealt}.`);
    }
  }
  checkBossPhase(battle, events);
  return events;
}

export function knockback(battle, from, target, events) {
  const dx = Math.sign(target.x - from.x), dy = Math.sign(target.y - from.y);
  const nx = target.x + dx, ny = target.y + dy;
  if (!inBoard(nx, ny)) return;
  if (terrainAt(battle, nx, ny).move >= 99) {
    applyDamage(battle, target, 3, events, from);
    events.push({ type: 'slam', unit: target, amount: 3 });
    return;
  }
  if (unitAt(battle, nx, ny)) return;
  target.x = nx; target.y = ny;
  events.push({ type: 'knockback', unit: target });
}

export function checkBossPhase(battle, events) {
  const boss = battle.units.find((u) => u.isBoss);
  if (boss && boss.alive && boss.phase === 1 && boss.hp <= boss.maxHp / 2) {
    boss.phase = 2;
    boss.atk += 3;
    boss.spd += 2;
    boss.cd = 0;
    events.push({ type: 'bossphase', unit: boss });
    battle.log.push('Vex unfurls the Hollow Standard — phase II!');
  }
}

// Tiles a skill would affect if aimed at (tx,ty). Cross = center + 4
// neighbours; line = every tile from caster through target to board edge.
export function skillTiles(battle, caster, skillId, tx, ty) {
  const skill = SKILLS[skillId];
  if (!skill) return [];
  if (skill.shape === 'cross') {
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: tx + dx, y: ty + dy }))
      .filter((t) => inBoard(t.x, t.y));
  }
  if (skill.shape === 'line') {
    const dx = Math.sign(tx - caster.x), dy = Math.sign(ty - caster.y);
    if (dx === 0 && dy === 0) return [];
    const tiles = [];
    let x = caster.x + dx, y = caster.y + dy;
    while (inBoard(x, y) && tiles.length < 6) {
      tiles.push({ x, y });
      x += dx; y += dy;
    }
    return tiles;
  }
  return [{ x: tx, y: ty }];
}

export function skillTargets(battle, caster, skillId, tx, ty) {
  const skill = SKILLS[skillId];
  const tiles = skillTiles(battle, caster, skillId, tx, ty);
  return battle.units.filter((u) => {
    if (!u.alive) return false;
    if (!tiles.some((t) => t.x === u.x && t.y === u.y)) return false;
    if (skill.shape === 'heal') return u.side === caster.side;
    return u.side !== caster.side;
  });
}

// Cast a skill at a tile. Caller validates range/cooldown first.
export function resolveSkill(battle, caster, tx, ty, rng) {
  const events = [];
  const skill = SKILLS[caster.skill];
  caster.cd = skill.cd;
  events.push({ type: 'skill', caster, skillId: caster.skill, x: tx, y: ty });
  battle.log.push(`${caster.name} used ${skill.name}.`);

  if (skill.shape === 'self-aura') {
    for (const u of battle.units) {
      if (u.alive && u.side === caster.side && manhattan(u, caster) <= 1) {
        u.statuses.shield = Math.max(u.statuses.shield, 8);
        u.statuses.rally = 2;
        events.push({ type: 'status', unit: u, status: 'shield' });
      }
    }
    gainXp(battle, caster, 18, events);
    return events;
  }
  if (skill.shape === 'heal') {
    const target = unitAt(battle, tx, ty);
    if (target && target.side === caster.side) {
      const healed = Math.min(skill.heal, target.maxHp - target.hp);
      target.hp += healed;
      target.statuses.poison = 0;
      events.push({ type: 'heal', unit: target, amount: healed });
      gainXp(battle, caster, 24, events);
    }
    return events;
  }
  const targets = skillTargets(battle, caster, caster.skill, tx, ty);
  for (const target of targets) {
    const sub = resolveAttack(battle, caster, target, rng, {
      powerBonus: skill.power || 0,
      noCounter: true,
      poison: caster.skill === 'venom' || caster.skill === 'hex',
      knockback: caster.skill === 'mortar' || caster.skill === 'slam',
      stunChance: caster.skill === 'chain' ? 0.35 : 0,
    });
    events.push(...sub);
  }
  if (!targets.length) events.push({ type: 'whiff', caster, x: tx, y: ty });
  return events;
}

// Start-of-turn ticks: poison damage, fort healing, cooldown. Returns
// events; a stunned unit reports {stunned:true} and loses its action.
export function beginTurn(battle, unit, rng) {
  const events = [];
  if (unit.cd > 0) unit.cd--;
  if (unit.statuses.rally > 0) unit.statuses.rally--;
  if (unit.statuses.poison > 0) {
    unit.statuses.poison--;
    applyDamage(battle, unit, 5, events, null);
    events.push({ type: 'poison', unit, amount: 5 });
    battle.log.push(`${unit.name} suffers 5 poison damage.`);
  }
  const t = terrainAt(battle, unit.x, unit.y);
  if (unit.alive && t.heal > 0 && unit.hp < unit.maxHp) {
    const healed = Math.min(t.heal, unit.maxHp - unit.hp);
    unit.hp += healed;
    events.push({ type: 'heal', unit, amount: healed });
  }
  if (unit.statuses.stun > 0) {
    unit.statuses.stun = 0;
    events.push({ type: 'stunned', unit });
    battle.log.push(`${unit.name} is stunned and loses the turn.`);
    return { events, stunned: true };
  }
  return { events, stunned: false };
}

// Advance to the next unit; wraps into a new round (initiative re-rolled by
// speed) and checks the survive objective. Returns {roundStarted}.
export function advanceTurn(battle) {
  const cur = activeUnit(battle);
  if (cur) cur.acted = true;
  battle.qIndex++;
  if (!activeUnit(battle)) {
    battle.round++;
    rebuildQueue(battle);
    return { roundStarted: true };
  }
  return { roundStarted: false };
}

export function checkBattleEnd(battle) {
  if (battle.over) return battle.result;
  const heroesAlive = battle.units.some((u) => u.alive && u.side === 'hero');
  const enemiesAlive = battle.units.some((u) => u.alive && u.side === 'enemy');
  const boss = battle.units.find((u) => u.isBoss);
  let result = null;
  if (!heroesAlive) result = 'defeat';
  else if (battle.objective.type === 'rout' && !enemiesAlive) result = 'victory';
  else if (battle.objective.type === 'boss' && boss && !boss.alive) result = 'victory';
  else if (battle.objective.type === 'seize' &&
    battle.units.some((u) => u.alive && u.side === 'hero' &&
      battle.bannerTiles.some((t) => t.x === u.x && t.y === u.y))) result = 'victory';
  else if (battle.objective.type === 'survive' && battle.round > battle.objective.rounds) result = 'victory';
  if (result) {
    battle.over = true;
    battle.result = result;
  }
  return result;
}

// --- Generated battles (skirmish / endless) -------------------------------

const SKIRMISH_KINDS = ['husk', 'spearman', 'archer', 'cultist', 'brute', 'wraith'];

export function generateSkirmish(rng, wave = 0) {
  const chars = ['.', '.', '.', '.', 'F', 'F', 'H', '=', 'T'];
  const map = [];
  for (let y = 0; y < BOARD_H; y++) {
    let row = '';
    for (let x = 0; x < BOARD_W; x++) {
      if (x <= 1 || x >= BOARD_W - 2) row += rng() < 0.15 ? 'F' : '.';
      else row += chars[Math.floor(rng() * chars.length)];
    }
    map.push(row);
  }
  // A river with one bridge keeps generated maps tactically interesting.
  if (rng() < 0.6) {
    const riverX = 4 + Math.floor(rng() * 4);
    const bridgeY = 1 + Math.floor(rng() * 6);
    for (let y = 0; y < BOARD_H; y++) {
      const row = map[y].split('');
      row[riverX] = y === bridgeY ? 'B' : 'R';
      map[y] = row.join('');
    }
  }
  const heroes = [['knight', 1, 3], ['ranger', 0, 2], ['mage', 1, 5], ['cleric', 0, 4], ['rogue', 2, 4], ['engineer', 0, 6]];
  const count = 6 + Math.min(4, wave);
  const enemies = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let x, y, guard = 0;
    do {
      x = 8 + Math.floor(rng() * 4);
      y = Math.floor(rng() * BOARD_H);
      guard++;
    } while ((used.has(key(x, y)) || map[y][x] === 'R') && guard < 40);
    used.add(key(x, y));
    enemies.push([SKIRMISH_KINDS[Math.floor(rng() * SKIRMISH_KINDS.length)], x, y]);
  }
  if (wave > 0 && wave % 3 === 0) enemies.push(['boss', 10, 3]);
  return {
    name: wave > 0 ? `Endless Wave ${wave}` : 'Skirmish — Random Field',
    objective: wave > 0 && wave % 3 === 0 ? 'boss' : 'rout',
    rounds: 0, story: wave > 0 ? 'The mist sends another wave.' : 'A field chosen by fate.',
    map, heroes, enemies,
  };
}

export { LEVELS };
