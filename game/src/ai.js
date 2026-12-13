// ai.js — decision making for enemy units and for the ?bot=1 hero player.
// Both sides share one scorer so bot playtests honestly exercise the same
// tactics the enemies use: expected damage, kill bonuses, focus on wounded
// and high-threat targets, terrain safety, and skill timing.

import {
  reachableTiles, forecastAttack, skillTargets, skillTiles, terrainAt,
  manhattan, unitAt, key, effectiveRange,
} from './engine.js';
import { SKILLS } from './data.js';

// How attractive a target is: expected damage dealt, a large bonus for a
// likely kill, focus fire on the wounded, and respect for dangerous foes
// (mages and the boss outrank husks).
function targetScore(battle, attacker, defender, powerBonus = 0) {
  const f = forecastAttack(battle, attacker, defender, powerBonus);
  const expected = (f.hit / 100) * f.dmg * (1 + f.crit / 100 * 0.6);
  let score = expected * 2;
  if (f.dmg >= defender.hp) score += 26 * (f.hit / 100); // kill shot
  score += (1 - defender.hp / defender.maxHp) * 9; // finish the wounded
  if (defender.cls === 'mage' || defender.cls === 'cleric') score += 5;
  if (defender.isBoss) score += 7;
  if (f.counter) score -= (f.counter.hit / 100) * f.counter.dmg * 0.9;
  return { score, forecast: f };
}

// Safety of ending a move on a tile: terrain cover minus how many foes can
// reach it next round. Keeps archers on hills and everyone out of rivers
// of blades when they cannot attack.
function tileSafety(battle, unit, x, y) {
  const t = terrainAt(battle, x, y);
  let score = t.evade * 0.12 + t.def * 1.6 + t.heal * 0.5;
  if (unit.range[1] > 1) score += t.range * 4;
  for (const foe of battle.units) {
    if (!foe.alive || foe.side === unit.side) continue;
    const dist = Math.abs(foe.x - x) + Math.abs(foe.y - y);
    if (dist <= foe.mov + foe.range[1]) score -= foe.atk * 0.22;
  }
  return score;
}

// Best skill cast from a given tile, or null. Values multi-target crosses,
// heals on the wounded, rally when allies cluster, venom on healthy foes.
function bestSkillFrom(battle, unit, fromX, fromY) {
  if (!unit.skill || unit.cd > 0) return null;
  const skill = SKILLS[unit.skill];
  const ghost = { ...unit, x: fromX, y: fromY };

  if (skill.shape === 'self-aura') {
    const allies = battle.units.filter((u) =>
      u.alive && u.side === unit.side && Math.abs(u.x - fromX) + Math.abs(u.y - fromY) <= 1);
    const unshielded = allies.filter((u) => u.statuses.shield === 0).length;
    if (allies.length >= 3 && unshielded >= 2) {
      return { tx: fromX, ty: fromY, score: 14 + allies.length * 3 };
    }
    return null;
  }
  if (skill.shape === 'heal') {
    let best = null;
    for (const ally of battle.units) {
      if (!ally.alive || ally.side !== unit.side) continue;
      const d = Math.abs(ally.x - fromX) + Math.abs(ally.y - fromY);
      if (d < skill.range[0] || d > skill.range[1]) continue;
      const missing = ally.maxHp - ally.hp;
      if (missing < 7 && ally.statuses.poison === 0) continue;
      const score = Math.min(skill.heal, missing) * 1.7 +
        (ally.statuses.poison > 0 ? 8 : 0) + (ally.hp < ally.maxHp * 0.35 ? 12 : 0);
      if (!best || score > best.score) best = { tx: ally.x, ty: ally.y, score };
    }
    return best;
  }
  // Damage skills: try every aim tile inside skill range.
  let best = null;
  for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 12; tx++) {
    const d = Math.abs(tx - fromX) + Math.abs(ty - fromY);
    if (d < skill.range[0] || d > skill.range[1]) continue;
    const targets = skillTargets(battle, ghost, unit.skill, tx, ty);
    if (!targets.length) continue;
    if (skill.shape === 'line' && tx !== fromX && ty !== fromY) continue;
    let score = 0;
    for (const target of targets) {
      score += targetScore(battle, ghost, target, skill.power || 0).score;
    }
    if (unit.skill === 'venom' || unit.skill === 'hex') {
      if (targets[0].statuses.poison > 0) score -= 8;
      else score += 7;
    }
    if (unit.skill === 'chain' && targets.length >= 2) score += 8;
    if (!best || score > best.score) best = { tx, ty, score };
  }
  // Only spend a cooldown when it clearly beats a plain attack.
  return best && best.score > 15 ? best : null;
}

// Choose a full action for `unit`: { moveTo:{x,y,path}|null,
// action:{kind:'attack',targetId}|{kind:'skill',tx,ty}|{kind:'wait'} }.
// Evaluates every reachable tile: attack from there, skill from there, or
// advance toward the objective / nearest foe when nothing is in reach.
export function chooseAction(battle, unit) {
  const reach = reachableTiles(battle, unit);
  const foes = battle.units.filter((u) => u.alive && u.side !== unit.side);
  let best = null;

  const consider = (candidate) => {
    if (!best || candidate.score > best.score) best = candidate;
  };

  for (const node of reach.values()) {
    const ghost = { ...unit, x: node.x, y: node.y };
    const safety = tileSafety(battle, unit, node.x, node.y);
    const [lo, hi] = effectiveRange(battle, ghost);

    // Plain attack from this tile.
    for (const foe of foes) {
      const d = Math.abs(foe.x - node.x) + Math.abs(foe.y - node.y);
      if (d < lo || d > hi) continue;
      const { score } = targetScore(battle, ghost, foe);
      consider({
        score: score + safety * 0.55,
        moveTo: node, action: { kind: 'attack', targetId: foe.id },
      });
    }
    // Skill from this tile.
    const skill = bestSkillFrom(battle, unit, node.x, node.y);
    if (skill) {
      consider({
        score: skill.score + safety * 0.55,
        moveTo: node, action: { kind: 'skill', tx: skill.tx, ty: skill.ty },
      });
    }
    // Advance: close on the objective (seize) or the nearest foe, preferring
    // covered tiles and keeping ranged units at their sweet distance.
    let goalDist;
    if (unit.side === 'hero' && battle.objective.type === 'seize' && battle.bannerTiles.length) {
      goalDist = Math.min(...battle.bannerTiles.map((t) =>
        Math.abs(t.x - node.x) + Math.abs(t.y - node.y)));
      if (goalDist === 0) {
        consider({ score: 500, moveTo: node, action: { kind: 'wait' } });
        continue;
      }
    } else {
      goalDist = foes.length
        ? Math.min(...foes.map((f) => Math.abs(f.x - node.x) + Math.abs(f.y - node.y)))
        : 0;
    }
    const ideal = unit.range[1] > 1 ? 3 : 1;
    const distPenalty = Math.abs(goalDist - ideal) * 2.4 + goalDist * 0.7;
    consider({
      score: 6 - distPenalty + safety,
      moveTo: node, action: { kind: 'wait' },
    });
  }

  if (!best) {
    return { moveTo: null, action: { kind: 'wait' } };
  }
  const moved = best.moveTo && (best.moveTo.x !== unit.x || best.moveTo.y !== unit.y);
  return { moveTo: moved ? best.moveTo : null, action: best.action };
}

// Convenience for the bot and for tests: does this unit have any legal
// offensive option right now? (Used to prove no soft-lock states.)
export function hasAnyMove(battle, unit) {
  return reachableTiles(battle, unit).size > 0;
}

export { manhattan, unitAt, key, skillTiles };
