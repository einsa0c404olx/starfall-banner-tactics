// main.js — game flow and input: campaign / skirmish / endless modes,
// player move-attack-skill interaction with forecast confirmation, animated
// enemy turns driven by ai.js, event presentation (floaters, particles,
// shake, sound), level-up boons, the war council, ?shot= staged screenshot
// states and the ?bot=1 full-campaign autoplayer used for QA.

import { LEVELS, SKILLS, LEVELUP_BOONS, COUNCIL_CHOICES, HERO_ORDER } from './data.js';
import {
  makeRng, makeBattle, makeHeroUnit, generateSkirmish, activeUnit, unitById,
  unitAt, reachableTiles, forecastAttack, resolveAttack, resolveSkill,
  beginTurn, advanceTurn, checkBattleEnd, skillTargets, manhattan, key,
  effectiveRange,
} from './engine.js';
import { chooseAction } from './ai.js';
import { drawScene, tileAtPoint, tileCenter, W, H } from './render.js';
import { Sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '42', 10) || 42;
const shotMode = params.get('shot');
const botMode = params.get('bot') === '1';

// Surface runtime errors in the DOM so headless QA can assert zero errors.
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e)));
const origConsoleError = console.error.bind(console);
console.error = (...args) => { window.__errors.push(args.join(' ')); origConsoleError(...args); };

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sfx = new Sfx();

const state = {
  screen: 'campaign',
  mode: 'campaign',
  levelIndex: 0,
  unlocked: 0,
  campaignDone: false,
  bestWave: 0,
  endlessWave: 1,
  rosterSave: null,
  rosterSaveAtStart: null,
  rosterUnits: [],
  battle: null,
  pendingBoons: [],
  councilChoices: COUNCIL_CHOICES,
  rng: makeRng(seed),
  ui: {
    buttons: [], hover: null, hoverPoint: null, selectedId: null,
    previewTargetId: null, mode: 'move', reachable: null, skillAim: null,
    floaters: [], particles: [], shake: 0, banner: null,
    paused: false, help: false, muted: false, animating: false,
    canUndo: false, preMove: null, busyUntil: 0, afterBusy: null, aiAt: 0,
  },
};
const ui = state.ui;
let clock = 0; // seconds, advanced by rAF; shot mode freezes a good frame

// --- Roster persistence ----------------------------------------------------

function freshRosterSave() {
  const save = {};
  for (const cls of HERO_ORDER) {
    const u = makeHeroUnit(cls, 0, 0);
    save[cls] = pickSave(u);
  }
  return save;
}
function pickSave(u) {
  return {
    hp: u.hp, maxHp: u.maxHp, atk: u.atk, def: u.def, spd: u.spd, mov: u.mov,
    crit: u.crit, acc: u.acc, level: u.level, xp: u.xp,
    statuses: { poison: 0, stun: 0, shield: 0, rally: 0 },
  };
}
function refreshRosterUnits() {
  state.rosterUnits = HERO_ORDER.map((cls) => makeHeroUnit(cls, 0, 0, state.rosterSave[cls]));
}
function syncRosterFromBattle() {
  for (const u of state.battle.units) {
    if (u.side === 'hero') state.rosterSave[u.cls] = pickSave(u);
  }
  refreshRosterUnits();
  persist();
}
function persist() {
  try {
    localStorage.setItem('starfall-banner', JSON.stringify({
      unlocked: state.unlocked, campaignDone: state.campaignDone,
      bestWave: state.bestWave, rosterSave: state.rosterSave,
    }));
  } catch { /* private mode: progress simply will not persist */ }
}
function loadPersisted() {
  try {
    const raw = localStorage.getItem('starfall-banner');
    if (!raw) return;
    const data = JSON.parse(raw);
    state.unlocked = data.unlocked || 0;
    state.campaignDone = !!data.campaignDone;
    state.bestWave = data.bestWave || 0;
    if (data.rosterSave) state.rosterSave = data.rosterSave;
  } catch { /* corrupted save: start fresh */ }
}

// --- Battle lifecycle ------------------------------------------------------

function startBattle(mode, levelIndex = 0, wave = 1) {
  state.mode = mode;
  state.levelIndex = levelIndex;
  state.endlessWave = wave;
  state.rosterSaveAtStart = JSON.parse(JSON.stringify(state.rosterSave));
  let battle;
  if (mode === 'campaign') {
    battle = makeBattle(LEVELS[levelIndex], state.rosterSave, state.rng, { enemyLevel: levelIndex + 1 });
  } else if (mode === 'skirmish') {
    battle = makeBattle(generateSkirmish(state.rng, 0), null, state.rng);
  } else {
    battle = makeBattle(generateSkirmish(state.rng, wave), state.rosterSave, state.rng,
      { enemyScale: 1 + (wave - 1) * 0.14, wave, enemyLevel: 1 + wave });
  }
  state.battle = battle;
  state.pendingBoons = [];
  state.levelUpsThisBattle = [];
  ui.floaters = [];
  ui.particles = [];
  ui.previewTargetId = null;
  ui.mode = 'move';
  ui.paused = false;
  ui.help = false;
  ui.animating = false;
  ui.afterBusy = null;
  state.screen = 'battle';
  showBanner(battle.levelName.toUpperCase(), battle.objective.text, 2.2);
  sfx.banner();
  beginActiveTurn();
  announce(`${battle.levelName}. ${battle.objective.text}.`);
}

function showBanner(text, sub, dur = 1.8) {
  ui.banner = { text, sub, dur, until: clock + dur };
}

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

function busy(ms, after) {
  ui.animating = true;
  ui.busyUntil = clock + ms / 1000;
  ui.afterBusy = after;
}

function beginActiveTurn() {
  const battle = state.battle;
  if (!battle || battle.over) return;
  const unit = activeUnit(battle);
  if (!unit) { // round wrapped inside advanceTurn; try again
    beginActiveTurn();
    return;
  }
  ui.selectedId = unit.id;
  ui.previewTargetId = null;
  ui.mode = 'move';
  ui.skillAim = null;
  ui.canUndo = false;
  ui.preMove = null;
  const { events, stunned } = beginTurn(battle, unit, state.rng);
  presentEvents(events);
  if (checkBattleEnd(battle)) { finishBattle(); return; }
  if (!unit.alive || stunned) {
    busy(stunned ? 750 : 450, () => { advanceTurn(battle); afterAdvance(); });
    return;
  }
  if (unit.side === 'hero') {
    ui.reachable = reachableTiles(battle, unit);
    ui.animating = false;
    announce(`${unit.name}'s turn.`);
  } else {
    ui.reachable = null;
    ui.animating = true;
    ui.aiAt = clock + 0.62;
  }
}

function afterAdvance() {
  const battle = state.battle;
  if (checkBattleEnd(battle)) { finishBattle(); return; }
  const prevRound = battle.round;
  beginActiveTurn();
  if (battle.round !== prevRound) {
    // round incremented inside advanceTurn before beginActiveTurn read it
  }
}

function endUnitTurn() {
  const battle = state.battle;
  ui.previewTargetId = null;
  ui.mode = 'move';
  if (checkBattleEnd(battle)) { finishBattle(); return; }
  const roundBefore = battle.round;
  const { roundStarted } = advanceTurn(battle);
  if (checkBattleEnd(battle)) { finishBattle(); return; }
  if (roundStarted && battle.round !== roundBefore) {
    showBanner(`ROUND ${battle.round}`, battle.objective.text, 1.5);
    sfx.banner();
  }
  beginActiveTurn();
}

function finishBattle() {
  const battle = state.battle;
  ui.animating = false;
  ui.afterBusy = null;
  const victory = battle.result === 'victory';
  if (victory) sfx.victory(); else sfx.defeat();
  showBanner(victory ? '★ VICTORY ★' : '✕ DEFEAT ✕',
    victory ? 'The banner still flies.' : 'The mist takes the field.', 2.0);
  if (state.mode === 'campaign' && victory) {
    if (state.levelIndex >= state.unlocked) {
      state.unlocked = Math.min(5, state.levelIndex + 1);
    }
    if (state.levelIndex === 4) state.campaignDone = true;
  }
  if (state.mode === 'endless' && victory) {
    state.bestWave = Math.max(state.bestWave, state.endlessWave);
  }
  syncRosterFromBattle();
  // Level-up boons are chosen on the victory screen, one hero at a time.
  state.pendingBoons = [];
  if (victory) {
    const seen = new Set();
    for (const unit of state.levelUpsThisBattle || []) {
      if (seen.has(unit.cls)) continue;
      seen.add(unit.cls);
      const rosterUnit = state.rosterUnits.find((u) => u.cls === unit.cls);
      if (!rosterUnit) continue;
      const pool = [...LEVELUP_BOONS];
      const choices = [];
      for (let i = 0; i < 3; i++) {
        choices.push(pool.splice(Math.floor(state.rng() * pool.length), 1)[0]);
      }
      state.pendingBoons.push({ unit: rosterUnit, choices });
    }
  }
  busy(1150, () => {
    state.screen = victory ? 'victory' : 'defeat';
    announce(victory ? 'Victory.' : 'Defeat.');
  });
}

// --- Event presentation: floaters, particles, shake, sound -----------------

function burst(x, y, color, count = 14, speed = 130) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2;
    const v = speed * (0.35 + state.rng() * 0.85);
    ui.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
      t: 0, life: 0.55 + state.rng() * 0.5, color,
      size: 2 + state.rng() * 3.2,
    });
  }
}

function floater(unit, text, color, big = false, dy = 0) {
  const c = tileCenter(unit.rx, unit.ry);
  ui.floaters.push({ x: c.x, y: c.y - 86 + dy, text, color, big, t: 0 });
}

function presentEvents(events) {
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        floater(e.defender, `-${e.amount}`, e.attacker.side === 'hero' ? '#ffffff' : '#ffb59a');
        burst(...Object.values(tileCenter(e.defender.rx, e.defender.ry)), '#ffd9a8', 10);
        if (e.attacker.range[1] > 1) sfx.bowShot(); else sfx.swordHit();
        ui.shake = Math.max(ui.shake, 0.32);
        break;
      case 'crit':
        floater(e.defender, `CRIT ${e.amount}!`, '#ffd66e', true);
        burst(...Object.values(tileCenter(e.defender.rx, e.defender.ry)), '#ffd66e', 24, 180);
        sfx.crit();
        ui.shake = Math.max(ui.shake, 0.62);
        break;
      case 'miss':
        floater(e.defender, `MISS — ${e.reason}`, '#a8c8e8');
        sfx.miss();
        break;
      case 'heal':
        floater(e.unit, `+${e.amount}`, '#8fe870');
        burst(...Object.values(tileCenter(e.unit.rx, e.unit.ry)), '#b8ffb0', 12, 80);
        sfx.heal();
        break;
      case 'poison':
        floater(e.unit, `PSN -${e.amount}`, '#7ee85a');
        sfx.poison();
        break;
      case 'shield':
        floater(e.unit, `SHIELD -${e.amount}`, '#7fe3ff', false, 22);
        break;
      case 'status':
        floater(e.unit, e.status === 'poison' ? 'POISONED' : e.status === 'stun' ? 'STUNNED' : 'SHIELDED',
          e.status === 'poison' ? '#7ee85a' : e.status === 'stun' ? '#ffd166' : '#7fe3ff', false, -24);
        break;
      case 'stunned':
        floater(e.unit, 'STUNNED — turn lost', '#ffd166', true);
        break;
      case 'death': {
        e.unit.deathT = 1;
        const c = tileCenter(e.unit.rx, e.unit.ry);
        burst(c.x, c.y - 30, e.unit.side === 'hero' ? '#f3d27a' : '#ff9a7a', 30, 170);
        floater(e.unit, e.unit.isBoss ? 'THE STANDARD FALLS' : 'FALLEN', '#ffffff', true);
        sfx.death();
        ui.shake = Math.max(ui.shake, 0.55);
        break;
      }
      case 'levelup':
        floater(e.unit, 'LEVEL UP!', '#bdefff', true, -30);
        burst(...Object.values(tileCenter(e.unit.rx, e.unit.ry)), '#bdefff', 26, 150);
        sfx.levelUp();
        (state.levelUpsThisBattle = state.levelUpsThisBattle || []).push(e.unit);
        break;
      case 'bossphase':
        showBanner('PHASE II', 'Vex unfurls the Hollow Standard — Starfall Ruin awakens!', 2.4);
        ui.shake = Math.max(ui.shake, 0.9);
        sfx.crit();
        break;
      case 'skill': {
        const c = tileCenter(e.x, e.y);
        if (e.skillId === 'chain' || e.skillId === 'starfall') {
          sfx.lightning();
          burst(c.x, c.y - 20, '#7fe3ff', 30, 210);
          ui.shake = Math.max(ui.shake, 0.6);
        } else if (e.skillId === 'mortar' || e.skillId === 'slam') {
          sfx.mortar();
          burst(c.x, c.y - 10, '#ffb03a', 30, 200);
          ui.shake = Math.max(ui.shake, 0.7);
        } else if (e.skillId === 'mend') sfx.heal();
        else if (e.skillId === 'rally') { sfx.banner(); burst(c.x, c.y - 40, '#ffd66e', 22, 120); }
        else if (e.skillId === 'volley') sfx.bowShot();
        else if (e.skillId === 'venom' || e.skillId === 'hex') sfx.poison();
        break;
      }
      case 'knockback':
        floater(e.unit, 'KNOCKED BACK', '#ffd9a8', false, 20);
        break;
      case 'slam':
        floater(e.unit, `SLAM -${e.amount}`, '#ffb03a');
        break;
      case 'whiff':
        floater(e.caster, 'NO TARGETS', '#c9bde0');
        break;
      default:
        break;
    }
  }
}

// --- Player actions ----------------------------------------------------------

function animateMove(unit, path, done) {
  unit.pathQueue = path.slice(1);
  sfx.move();
  const ms = Math.max(180, path.length * 105);
  busy(ms, done);
}

function playerMoveTo(node) {
  const battle = state.battle;
  const active = activeUnit(battle);
  ui.preMove = { x: active.x, y: active.y };
  active.x = node.x;
  active.y = node.y;
  active.moved = true;
  ui.previewTargetId = null;
  animateMove(active, node.path, () => {
    ui.animating = false;
    ui.canUndo = true;
    ui.reachable = null;
    if (checkBattleEnd(battle)) finishBattle(); // seize objective
    announce(`${active.name} moved. Choose a target or Wait.`);
  });
}

function playerAttack(target) {
  const battle = state.battle;
  const active = activeUnit(battle);
  const events = resolveAttack(battle, active, target, state.rng);
  presentEvents(events);
  busy(780, endUnitTurn);
}

function playerSkill(tx, ty) {
  const battle = state.battle;
  const active = activeUnit(battle);
  const events = resolveSkill(battle, active, tx, ty, state.rng);
  presentEvents(events);
  ui.mode = 'move';
  ui.skillAim = null;
  busy(880, endUnitTurn);
}

function enemyTakeTurn(unit) {
  const battle = state.battle;
  const plan = chooseAction(battle, unit);
  const doAction = () => {
    if (battle.over) return;
    if (plan.action.kind === 'attack') {
      const target = unitById(battle, plan.action.targetId);
      if (target && target.alive) {
        presentEvents(resolveAttack(battle, unit, target, state.rng));
      }
      busy(800, endUnitTurn);
    } else if (plan.action.kind === 'skill') {
      presentEvents(resolveSkill(battle, unit, plan.action.tx, plan.action.ty, state.rng));
      busy(900, endUnitTurn);
    } else {
      busy(320, endUnitTurn);
    }
  };
  if (plan.moveTo) {
    unit.x = plan.moveTo.x;
    unit.y = plan.moveTo.y;
    unit.moved = true;
    animateMove(unit, plan.moveTo.path, doAction);
  } else {
    doAction();
  }
}

// --- Input -------------------------------------------------------------------

function handleButton(id) {
  sfx.ensureStarted();
  const battle = state.battle;
  const active = battle ? activeUnit(battle) : null;
  if (id === 'mute') {
    ui.muted = !ui.muted;
    sfx.setMuted(ui.muted);
    return;
  }
  if (id === 'help') { ui.help = true; ui.paused = false; sfx.click(); return; }
  if (id === 'close-help') { ui.help = false; sfx.click(); return; }
  if (id === 'pause') { ui.paused = true; sfx.click(); return; }
  if (id === 'resume') { ui.paused = false; sfx.click(); return; }
  if (id === 'menu') {
    ui.paused = false;
    state.screen = 'campaign';
    refreshRosterUnits();
    sfx.click();
    return;
  }
  if (id === 'continue') {
    sfx.select();
    startBattle('campaign', state.campaignDone ? 4 : Math.min(state.unlocked, 4));
    return;
  }
  if (id.startsWith('level-')) {
    sfx.select();
    startBattle('campaign', parseInt(id.slice(6), 10));
    return;
  }
  if (id === 'skirmish') { sfx.select(); startBattle('skirmish'); return; }
  if (id === 'endless') {
    sfx.select();
    state.rosterSave = freshRosterSave();
    refreshRosterUnits();
    startBattle('endless', 0, 1);
    return;
  }
  if (id === 'retry' || id === 'restart') {
    ui.paused = false;
    state.rosterSave = JSON.parse(JSON.stringify(state.rosterSaveAtStart || state.rosterSave));
    refreshRosterUnits();
    sfx.select();
    startBattle(state.mode, state.levelIndex, state.endlessWave);
    return;
  }
  if (id === 'next') {
    sfx.select();
    if (state.mode === 'endless') {
      // Between waves the company catches its breath.
      for (const cls of HERO_ORDER) {
        const s = state.rosterSave[cls];
        s.hp = Math.min(s.maxHp, Math.max(s.hp, Math.ceil(s.maxHp * 0.4)) + Math.ceil(s.maxHp * 0.3));
      }
      refreshRosterUnits();
      startBattle('endless', 0, state.endlessWave + 1);
    } else {
      state.screen = 'council';
    }
    return;
  }
  if (id.startsWith('boon-')) {
    const pending = state.pendingBoons[0];
    if (pending) {
      const boon = pending.choices[parseInt(id.slice(5), 10)];
      boon.apply(pending.unit);
      state.rosterSave[pending.unit.cls] = pickSave(pending.unit);
      state.pendingBoons.shift();
      sfx.levelUp();
      persist();
      refreshRosterUnits();
      // pending.unit referenced the old roster object; rebind the rest.
      for (const p of state.pendingBoons) {
        p.unit = state.rosterUnits.find((u) => u.cls === p.unit.cls) || p.unit;
      }
    }
    return;
  }
  if (id.startsWith('council-')) {
    const choice = state.councilChoices[parseInt(id.slice(8), 10)];
    for (const cls of HERO_ORDER) {
      const s = state.rosterSave[cls];
      if (choice.id === 'forge') s.atk += 1;
      else if (choice.id === 'hospital') s.hp = s.maxHp;
      else if (choice.id === 'drill') { s.def += 1; s.spd += 1; }
    }
    refreshRosterUnits();
    sfx.banner();
    startBattle('campaign', state.levelIndex + 1);
    return;
  }
  if (!active || active.side !== 'hero' || ui.animating || battle.over) return;
  if (id === 'confirm-attack' && ui.previewTargetId) {
    const target = unitById(battle, ui.previewTargetId);
    if (target && target.alive) playerAttack(target);
  } else if (id === 'wait') {
    sfx.click();
    endUnitTurn();
  } else if (id === 'undo' && ui.canUndo && ui.preMove) {
    active.x = ui.preMove.x;
    active.y = ui.preMove.y;
    active.rx = active.x;
    active.ry = active.y;
    active.moved = false;
    ui.canUndo = false;
    ui.previewTargetId = null;
    ui.reachable = reachableTiles(battle, active);
    sfx.click();
  } else if (id === 'skill') {
    const skill = SKILLS[active.skill];
    if (!skill || active.cd > 0) return;
    if (skill.shape === 'self-aura') {
      playerSkill(active.x, active.y);
    } else {
      ui.mode = ui.mode === 'skill' ? 'move' : 'skill';
      ui.previewTargetId = null;
      sfx.select();
      announce(`Aiming ${skill.name}: click a violet tile.`);
    }
  }
}

function handleTileClick(tile) {
  const battle = state.battle;
  if (!battle || state.screen !== 'battle' || ui.animating || ui.paused || ui.help) return;
  const active = activeUnit(battle);
  if (!active || battle.over) return;
  const clicked = unitAt(battle, tile.x, tile.y);

  if (active.side !== 'hero') {
    if (clicked) ui.selectedId = clicked.id;
    return;
  }
  // Skill targeting.
  if (ui.mode === 'skill') {
    const skill = SKILLS[active.skill];
    const d = manhattan(active, tile);
    if (d >= skill.range[0] && d <= skill.range[1]) {
      if (skill.shape === 'line' && tile.x !== active.x && tile.y !== active.y) {
        announce('Piercing Volley fires in a straight line.');
        return;
      }
      if (skill.shape === 'heal' && (!clicked || clicked.side !== 'hero')) {
        announce('Dawn Mend needs an ally target.');
        return;
      }
      playerSkill(tile.x, tile.y);
    }
    return;
  }
  // Attack preview: click a foe inside range.
  if (clicked && clicked.side === 'enemy') {
    const [lo, hi] = effectiveRange(battle, active);
    const d = manhattan(active, clicked);
    if (d >= lo && d <= hi) {
      ui.previewTargetId = clicked.id;
      ui.selectedId = active.id;
      sfx.select();
      const f = forecastAttack(battle, active, clicked);
      announce(`Forecast: ${f.hit}% to hit for ${f.dmg}. Click Strike to confirm.`);
      return;
    }
    ui.selectedId = clicked.id; // inspect out-of-range foe
    ui.previewTargetId = null;
    return;
  }
  // Inspect any unit.
  if (clicked && clicked.id !== active.id) {
    ui.selectedId = clicked.id;
    ui.previewTargetId = null;
    sfx.click();
    return;
  }
  // Move.
  if (!active.moved && ui.reachable) {
    const node = ui.reachable.get(key(tile.x, tile.y));
    if (node && (node.x !== active.x || node.y !== active.y)) {
      ui.selectedId = active.id;
      playerMoveTo(node);
      return;
    }
  }
  ui.selectedId = active.id;
  ui.previewTargetId = null;
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * W,
    y: (event.clientY - rect.top) / rect.height * H,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  sfx.ensureStarted();
  const p = canvasPoint(event);
  ui.hoverPoint = p;
  for (let i = ui.buttons.length - 1; i >= 0; i--) {
    const b = ui.buttons[i];
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      handleButton(b.id);
      return;
    }
  }
  const tile = tileAtPoint(p.x, p.y);
  if (tile) handleTileClick(tile);
});

canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event);
  ui.hoverPoint = p;
  ui.hover = tileAtPoint(p.x, p.y);
  if (ui.mode === 'skill') ui.skillAim = ui.hover;
});

window.addEventListener('keydown', (event) => {
  const battle = state.battle;
  const active = battle ? activeUnit(battle) : null;
  const k = event.key.toLowerCase();
  if (k === 'm') { handleButton('mute'); return; }
  if (k === 'h') { ui.help = !ui.help; return; }
  if (k === 'escape') {
    if (ui.help) ui.help = false;
    else if (ui.mode === 'skill') ui.mode = 'move';
    else if (ui.previewTargetId) ui.previewTargetId = null;
    else if (state.screen === 'battle') ui.paused = !ui.paused;
    return;
  }
  if (state.screen === 'campaign' && (k === 'enter' || k === ' ')) {
    handleButton('continue');
    return;
  }
  if (!battle || state.screen !== 'battle' || ui.animating || ui.paused || ui.help) return;
  if (k === 'tab') {
    event.preventDefault();
    const alive = battle.units.filter((u) => u.alive);
    const idx = alive.findIndex((u) => u.id === ui.selectedId);
    ui.selectedId = alive[(idx + 1) % alive.length].id;
    return;
  }
  if (!active || active.side !== 'hero' || battle.over) return;
  if (k === ' ' || k === 'w') { event.preventDefault(); endUnitTurn(); }
  else if (k === 's') handleButton('skill');
  else if (k === 'u') handleButton('undo');
  else if (k === 'enter' && ui.previewTargetId) handleButton('confirm-attack');
  else if (k === 'r' && ui.paused) handleButton('restart');
});

// --- Bot: full campaign autoplayer for QA -----------------------------------

function runBot(botSeed) {
  const rng = makeRng(botSeed);
  const roster = freshRosterSave();
  const results = [];
  let lastBattle = null;
  for (let level = 0; level < LEVELS.length; level++) {
    const battle = makeBattle(LEVELS[level], roster, rng);
    lastBattle = battle;
    let guard = 0;
    while (!battle.over && guard++ < 4000) {
      if (battle.round > 40) { battle.over = true; battle.result = 'defeat'; break; }
      const unit = activeUnit(battle);
      if (!unit) { advanceTurn(battle); continue; }
      const { stunned } = beginTurn(battle, unit, rng);
      if (checkBattleEnd(battle)) break;
      if (!unit.alive || stunned) {
        advanceTurn(battle);
        checkBattleEnd(battle);
        continue;
      }
      const plan = chooseAction(battle, unit);
      if (plan.moveTo) {
        unit.x = plan.moveTo.x;
        unit.y = plan.moveTo.y;
        unit.rx = unit.x;
        unit.ry = unit.y;
        unit.moved = true;
      }
      if (checkBattleEnd(battle)) break;
      let events = [];
      if (plan.action.kind === 'attack') {
        const target = unitById(battle, plan.action.targetId);
        if (target && target.alive) events = resolveAttack(battle, unit, target, rng);
      } else if (plan.action.kind === 'skill') {
        events = resolveSkill(battle, unit, plan.action.tx, plan.action.ty, rng);
      }
      for (const e of events) {
        if (e.type === 'levelup') LEVELUP_BOONS[0].apply(e.unit); // bot picks Might
      }
      if (checkBattleEnd(battle)) break;
      advanceTurn(battle);
      checkBattleEnd(battle);
    }
    const heroesAlive = battle.units.filter((u) => u.alive && u.side === 'hero').length;
    results.push(`${LEVELS[level].name.split('.')[0]}:${battle.result || 'timeout'}` +
      `(r${battle.round},heroes ${heroesAlive}/6,kills ${battle.kills})`);
    for (const u of battle.units) if (u.side === 'hero') roster[u.cls] = pickSave(u);
    if (battle.result !== 'victory') break;
    // War council: heal between battles, like a sensible player.
    for (const cls of HERO_ORDER) roster[cls].hp = roster[cls].maxHp;
  }
  const won = results.length === LEVELS.length && results.every((r) => r.includes(':victory'));
  const summary = `BOT seed=${botSeed} ${won ? 'CAMPAIGN-WON' : 'CAMPAIGN-LOST'} ` +
    results.join(' ') + ` errors=${window.__errors.length}`;
  window.__botResult = summary;
  document.title = summary;
  if (statusEl) statusEl.textContent = summary;
  state.battle = lastBattle;
  state.rosterSave = roster;
  refreshRosterUnits();
  state.screen = lastBattle && lastBattle.result === 'victory' ? 'victory' : 'defeat';
  state.pendingBoons = [];
  return summary;
}

// --- Staged screenshot states (real game state, posed mid-battle) -----------

function stageUnit(battle, clsOrTitle, x, y, patch = {}) {
  const unit = battle.units.find((u) => u.cls === clsOrTitle) ||
    battle.units.find((u) => u.title === clsOrTitle);
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.rx = x; unit.ry = y;
  Object.assign(unit, patch);
  return unit;
}

function setQueue(battle, orderedUnits) {
  const rest = battle.units.filter((u) => u.alive && !orderedUnits.includes(u));
  battle.queue = [...orderedUnits, ...rest].map((u) => u.id);
  battle.qIndex = 0;
  for (const u of battle.units) { u.acted = false; u.moved = false; }
}

function stageShot(name) {
  state.rng = makeRng(42);
  if (name === 'campaign') {
    state.unlocked = 2;
    state.bestWave = 4;
    const levels = { knight: 3, ranger: 3, mage: 2, cleric: 3, rogue: 2, engineer: 2 };
    for (const cls of HERO_ORDER) {
      const s = state.rosterSave[cls];
      s.level = levels[cls];
      s.maxHp += (levels[cls] - 1) * 3;
      s.hp = s.maxHp;
      s.atk += levels[cls] - 1;
    }
    refreshRosterUnits();
    state.screen = 'campaign';
    return;
  }
  if (name === 'cover') {
    const battle = makeBattle(LEVELS[1], state.rosterSave, state.rng);
    state.battle = battle;
    state.mode = 'campaign';
    state.levelIndex = 1;
    battle.round = 3;
    const knight = stageUnit(battle, 'knight', 5, 3,
      { hp: 29, level: 3, statuses: { poison: 0, stun: 0, shield: 8, rally: 1 } });
    const mage = stageUnit(battle, 'mage', 6, 5, { hp: 21, level: 3 });
    const ranger = stageUnit(battle, 'ranger', 5, 1, { hp: 25, level: 2 });
    const rogue = stageUnit(battle, 'rogue', 5, 6, { hp: 19, level: 2 });
    const cleric = stageUnit(battle, 'cleric', 3, 5, { hp: 27, level: 2 });
    const engineer = stageUnit(battle, 'engineer', 2, 6, { hp: 24, level: 2 });
    const brute = stageUnit(battle, 'brute', 8, 3, { hp: 24 });
    const cultist = stageUnit(battle, 'cultist', 7, 4, { hp: 14 });
    const wraith = stageUnit(battle, 'wraith', 8, 5,
      { hp: 11, statuses: { poison: 2, stun: 0, shield: 0, rally: 0 } });
    const spearman = stageUnit(battle, 'spearman', 9, 3, { hp: 24 });
    const archer = stageUnit(battle, 'archer', 10, 1, { hp: 19 });
    stageUnit(battle, 'husk', 9, 5, { hp: 9 });
    const husks = battle.units.filter((u) => u.cls === 'husk');
    if (husks[1]) { husks[1].x = 11; husks[1].y = 6; husks[1].rx = 11; husks[1].ry = 6; }
    setQueue(battle, [mage, brute, knight, wraith, ranger, cultist, rogue, spearman, cleric, archer, engineer]);
    battle.log = [
      'Ser Branna used Rally Banner — the line holds.',
      'Kett poisoned Mist Wraith (venom strike).',
      'Tamsin Vale crit Cinder Brute for 17.',
      'Grave Archer missed Kett (fort cover).',
    ];
    ui.selectedId = mage.id;
    ui.previewTargetId = cultist.id;
    ui.mode = 'move';
    ui.reachable = reachableTiles(battle, mage);
    ui.hover = { x: cultist.x, y: cultist.y };
    const bc = tileCenter(brute.x, brute.y);
    ui.floaters = [
      { x: bc.x, y: bc.y - 92, text: 'CRIT 17!', color: '#ffd66e', big: true, t: 0.32 },
      { x: tileCenter(wraith.x, wraith.y).x + 38, y: tileCenter(wraith.x, wraith.y).y - 104,
        text: 'MISS — fort cover', color: '#a8c8e8', big: false, t: 0.4 },
    ];
    state.screen = 'battle';
    return;
  }
  if (name === 'boss') {
    const battle = makeBattle(LEVELS[4], state.rosterSave, state.rng, { enemyLevel: 4 });
    state.battle = battle;
    state.mode = 'campaign';
    state.levelIndex = 4;
    battle.round = 5;
    const knight = stageUnit(battle, 'knight', 6, 3,
      { hp: 24, maxHp: 42, level: 4, statuses: { poison: 0, stun: 0, shield: 8, rally: 1 } });
    const mage = stageUnit(battle, 'mage', 7, 4, { hp: 19, maxHp: 29, level: 4 });
    const ranger = stageUnit(battle, 'ranger', 4, 2, { hp: 22, maxHp: 31, level: 4 });
    const rogue = stageUnit(battle, 'rogue', 6, 6,
      { hp: 17, maxHp: 32, level: 4, statuses: { poison: 1, stun: 0, shield: 0, rally: 0 } });
    const cleric = stageUnit(battle, 'cleric', 5, 5, { hp: 26, maxHp: 33, level: 4 });
    const engineer = stageUnit(battle, 'engineer', 4, 6, { hp: 21, maxHp: 34, level: 4 });
    const boss = stageUnit(battle, 'boss', 8, 3, { hp: 34, phase: 2, atk: 16, spd: 9 });
    const brute = stageUnit(battle, 'brute', 9, 3, { hp: 18 });
    const wraith = stageUnit(battle, 'wraith', 8, 6,
      { hp: 12, statuses: { poison: 0, stun: 1, shield: 0, rally: 0 } });
    const cultists = battle.units.filter((u) => u.cls === 'cultist');
    if (cultists[0]) Object.assign(cultists[0], { x: 10, y: 2, rx: 10, ry: 2, hp: 15 });
    if (cultists[1]) Object.assign(cultists[1], { x: 10, y: 5, rx: 10, ry: 5, hp: 20 });
    const spearman = stageUnit(battle, 'spearman', 10, 4, { hp: 16 });
    const archer = stageUnit(battle, 'archer', 11, 4, { hp: 19 });
    setQueue(battle, [mage, boss, knight, wraith, ranger, rogue, cleric, engineer, brute, spearman, archer]);
    battle.log = [
      'Vex unfurls the Hollow Standard — phase II!',
      'Chain Lightning stunned Mist Wraith.',
      'Ser Branna used Rally Banner.',
      'Orin Ashveil is aiming Chain Lightning…',
    ];
    ui.selectedId = mage.id;
    ui.mode = 'skill';
    ui.skillAim = { x: boss.x, y: boss.y };
    ui.hover = { x: boss.x, y: boss.y };
    ui.reachable = reachableTiles(battle, mage);
    ui.floaters = [];
    state.screen = 'battle';
    return;
  }
  if (name === 'victory') {
    const battle = makeBattle(LEVELS[4], state.rosterSave, state.rng);
    state.battle = battle;
    state.mode = 'campaign';
    state.levelIndex = 4;
    battle.round = 7;
    battle.kills = 7;
    battle.damageDealt = 214;
    battle.over = true;
    battle.result = 'victory';
    const levels = { knight: 5, ranger: 4, mage: 4, cleric: 4, rogue: 4, engineer: 4 };
    for (const u of battle.units) {
      if (u.side === 'hero') {
        u.level = levels[u.cls];
        u.hp = Math.ceil(u.maxHp * (0.55 + (u.id % 4) * 0.12));
      } else {
        u.alive = false;
        u.hp = 0;
      }
    }
    syncRosterFromBattle();
    const knight = state.rosterUnits.find((u) => u.cls === 'knight');
    state.pendingBoons = [{
      unit: knight,
      choices: [LEVELUP_BOONS[0], LEVELUP_BOONS[3], LEVELUP_BOONS[1]],
    }];
    state.screen = 'victory';
    return;
  }
  if (name === 'help' || name === 'pause' || name === 'council') {
    const battle = makeBattle(LEVELS[0], state.rosterSave, state.rng);
    state.battle = battle;
    state.screen = name === 'council' ? 'council' : 'battle';
    state.levelIndex = 1;
    ui.help = name === 'help';
    ui.paused = name === 'pause';
    const first = activeUnit(battle);
    if (first) {
      ui.selectedId = first.id;
      ui.reachable = reachableTiles(battle, first);
    }
    return;
  }
  state.screen = 'campaign';
}

// --- Main loop ---------------------------------------------------------------

let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (!shotMode) clock += dt;
  else clock = 12.34; // frozen, flattering light for screenshots

  const battle = state.battle;
  if (battle) {
    for (const unit of battle.units) {
      // Glide along the movement path, else ease to the logical tile.
      if (unit.pathQueue && unit.pathQueue.length) {
        const target = unit.pathQueue[0];
        const dx = target.x - unit.rx;
        const dy = target.y - unit.ry;
        const dist = Math.hypot(dx, dy);
        const step = dt * 7.5;
        if (dist <= step) {
          unit.rx = target.x;
          unit.ry = target.y;
          unit.pathQueue.shift();
        } else {
          unit.rx += dx / dist * step;
          unit.ry += dy / dist * step;
        }
      } else {
        unit.rx += (unit.x - unit.rx) * Math.min(1, dt * 14);
        unit.ry += (unit.y - unit.ry) * Math.min(1, dt * 14);
      }
      if (unit.lunge) {
        unit.lunge.t += dt * 3.4;
        if (unit.lunge.t >= 1) unit.lunge = null;
      }
      if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt * 3.2);
      if (unit.deathT > 0) unit.deathT = Math.max(0, unit.deathT - dt * 1.1);
    }
  }
  if (!shotMode) { // screenshot staging freezes floaters at their posed age
    for (const f of ui.floaters) f.t += dt;
    ui.floaters = ui.floaters.filter((f) => f.t < 1.25);
    for (const p of ui.particles) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
    }
    ui.particles = ui.particles.filter((p) => p.t < p.life);
    ui.shake = Math.max(0, ui.shake - dt * 2.6);
  }

  if (!shotMode && !botMode) {
    if (ui.afterBusy && clock >= ui.busyUntil) {
      const after = ui.afterBusy;
      ui.afterBusy = null;
      after();
    } else if (state.screen === 'battle' && battle && !battle.over && ui.animating &&
      !ui.afterBusy && clock >= ui.aiAt) {
      const active = activeUnit(battle);
      if (active && active.side === 'enemy') enemyTakeTurn(active);
    }
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== W * dpr) {
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScene(ctx, state, clock);
  requestAnimationFrame(frame);
}

// --- Boot --------------------------------------------------------------------

// ?autotest=1 — QA driver that clicks through the real input handlers:
// campaign start, hero moves, attack previews, skill aiming, waiting,
// pause/help toggles. Reports into #status like the bot.
function runAutotest() {
  let step = 0;
  const clickAt = (x, y) => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      clientX: rect.left + x / W * rect.width,
      clientY: rect.top + y / H * rect.height,
      bubbles: true,
    }));
  };
  const clickButton = (id) => {
    const b = ui.buttons.find((btn) => btn.id === id);
    if (b) clickAt(b.x + b.w / 2, b.y + b.h / 2);
    return !!b;
  };
  const timer = setInterval(() => {
    step++;
    clock += 0.9; // fast-forward animation/AI timers under headless QA
    try {
      if (state.screen === 'campaign') clickButton('continue');
      else if (step === 3) { clickButton('help'); }
      else if (step === 4) { clickButton('close-help'); }
      else if (state.screen === 'battle' && state.battle && !ui.animating) {
        const active = activeUnit(state.battle);
        if (active && active.side === 'hero') {
          const phase = step % 5;
          if (phase === 0 && ui.reachable && !active.moved) {
            const nodes = [...ui.reachable.values()]
              .filter((n) => n.x !== active.x || n.y !== active.y);
            if (nodes.length) {
              const node = nodes[Math.floor(nodes.length / 2)];
              const c = tileCenter(node.x, node.y);
              clickAt(c.x, c.y);
            }
          } else if (phase === 1) {
            const [lo, hi] = effectiveRange(state.battle, active);
            const foe = state.battle.units.find((u) => u.alive && u.side === 'enemy' &&
              manhattan(active, u) >= lo && manhattan(active, u) <= hi);
            if (foe) { const c = tileCenter(foe.x, foe.y); clickAt(c.x, c.y); }
            else clickButton('wait');
          } else if (phase === 2) {
            if (!clickButton('confirm-attack')) clickButton('skill');
          } else if (phase === 3) {
            if (ui.mode === 'skill') {
              const foe = state.battle.units.find((u) => u.alive && u.side === 'enemy');
              const target = SKILLS[active.skill].shape === 'heal' ? active : foe;
              if (target) { const c = tileCenter(target.x, target.y); clickAt(c.x, c.y); }
              if (ui.mode === 'skill') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            } else clickButton('wait');
          } else {
            clickButton('wait');
          }
        }
      } else if (state.screen === 'victory' || state.screen === 'defeat') {
        clickButton('menu');
      }
    } catch (err) {
      window.__errors.push('autotest: ' + err.message);
    }
    if (step >= 60) {
      clearInterval(timer);
      const battle = state.battle;
      const summary = `AUTOTEST steps=${step} screen=${state.screen} buttons=${ui.buttons.length} ` +
        `round=${battle ? battle.round : '-'} errors=${window.__errors.length}` +
        (window.__errors.length ? ' first=' + window.__errors[0] : '');
      window.__botResult = summary;
      document.title = summary;
      if (statusEl) statusEl.textContent = summary;
    }
  }, 420);
}

state.rosterSave = freshRosterSave();
if (!shotMode && !botMode) loadPersisted();
refreshRosterUnits();
if (botMode) runBot(seed);
else if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
if (params.get('autotest') === '1') runAutotest();
