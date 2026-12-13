// render.js — draws every screen from state: the campaign map with roster
// cards, the battle board (terrain, move/attack/skill overlays, initiative
// queue, forecast panel, legend, log), and victory / council / help /
// pause overlays. Buttons are registered into ui.buttons as they are drawn
// so main.js hit-tests exactly what the player sees.

import {
  drawBackdrop, drawVignette, drawTerrainTile, drawUnitFigure,
  drawPortrait, drawBannerFlag, roundRectPath, hash2,
} from './art.js';
import { TERRAIN, SKILLS, LEVELS, HERO_CLASSES } from './data.js';
import {
  activeUnit, unitById, terrainAt, forecastAttack, effectiveRange,
  tilesInRangeFrom, skillTiles, key,
} from './engine.js';

export const W = 1280;
export const H = 720;
export const LAYOUT = {
  boardX: 18, boardY: 128, tile: 66,
  panelX: 824, panelW: 438,
};
export const tileCenter = (x, y) => ({
  x: LAYOUT.boardX + x * LAYOUT.tile + LAYOUT.tile / 2,
  y: LAYOUT.boardY + y * LAYOUT.tile + LAYOUT.tile / 2,
});
export function tileAtPoint(px, py) {
  const x = Math.floor((px - LAYOUT.boardX) / LAYOUT.tile);
  const y = Math.floor((py - LAYOUT.boardY) / LAYOUT.tile);
  return x >= 0 && y >= 0 && x < 12 && y < 8 ? { x, y } : null;
}

const TITLE_FONT = 'Georgia, "Times New Roman", serif';
const UI_FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

function text(ctx, str, x, y, size, color, opts = {}) {
  ctx.font = `${opts.bold ? 'bold ' : ''}${size}px ${opts.serif ? TITLE_FONT : UI_FONT}`;
  ctx.textAlign = opts.align || 'left';
  ctx.textBaseline = opts.baseline || 'alphabetic';
  if (opts.shadow) {
    ctx.fillStyle = 'rgba(8,5,18,0.75)';
    ctx.fillText(str, x + 2, y + 2);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

function panelBox(ctx, x, y, w, h, fill = 'rgba(22,18,42,0.88)', border = 'rgba(243,210,122,0.55)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, fill);
  grad.addColorStop(1, 'rgba(14,11,30,0.92)');
  ctx.fillStyle = grad;
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, x + 3, y + 3, w - 6, h - 6, 9);
  ctx.stroke();
}

function button(ctx, ui, id, x, y, w, h, label, opts = {}) {
  const hover = ui.hoverPoint && ui.hoverPoint.x >= x && ui.hoverPoint.x <= x + w &&
    ui.hoverPoint.y >= y && ui.hoverPoint.y <= y + h;
  const disabled = !!opts.disabled;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (opts.primary) {
    grad.addColorStop(0, hover && !disabled ? '#ffd97a' : '#f0bd4e');
    grad.addColorStop(1, hover && !disabled ? '#e09a2e' : '#c47f22');
  } else {
    grad.addColorStop(0, hover && !disabled ? 'rgba(96,80,150,0.95)' : 'rgba(58,48,98,0.92)');
    grad.addColorStop(1, 'rgba(34,27,64,0.95)');
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = grad;
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = opts.primary ? '#ffe9b0' : 'rgba(243,210,122,0.6)';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + (opts.sub ? -4 : 6), opts.size || 19,
    disabled ? 'rgba(255,255,255,0.4)' : opts.primary ? '#3a2408' : '#f6ecd2',
    { align: 'center', bold: true, serif: opts.serif });
  if (opts.sub) {
    text(ctx, opts.sub, x + w / 2, y + h / 2 + 17, 13,
      disabled ? 'rgba(255,255,255,0.35)' : opts.primary ? '#6e4a14' : '#c9bde0',
      { align: 'center' });
  }
  if (!disabled) ui.buttons.push({ id, x, y, w, h });
  return hover;
}

function hpBar(ctx, x, y, w, h, hp, maxHp, showNumbers = true) {
  ctx.fillStyle = 'rgba(10,8,20,0.78)';
  roundRectPath(ctx, x - 1.5, y - 1.5, w + 3, h + 3, 4);
  ctx.fill();
  const frac = Math.max(0, hp / maxHp);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (frac > 0.5) { grad.addColorStop(0, '#8fe870'); grad.addColorStop(1, '#3f9e3a'); }
  else if (frac > 0.25) { grad.addColorStop(0, '#ffd166'); grad.addColorStop(1, '#d98a2e'); }
  else { grad.addColorStop(0, '#ff9a7a'); grad.addColorStop(1, '#c93a2e'); }
  ctx.fillStyle = grad;
  if (frac > 0) {
    roundRectPath(ctx, x, y, Math.max(5, w * frac), h, 3);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, x, y, w, h, 3);
  ctx.stroke();
  if (showNumbers) {
    text(ctx, `${hp}/${maxHp}`, x + w / 2, y + h - 1.5, h - 1, '#ffffff',
      { align: 'center', bold: true, shadow: true });
  }
}

const STATUS_STYLE = {
  poison: ['PSN', '#7ee85a'],
  stun: ['STUN', '#ffd166'],
  shield: ['SHIELD', '#7fe3ff'],
  rally: ['RALLY', '#ffb347'],
};

function statusChips(ctx, unit, cx, y, alignCenter = true) {
  const active = [];
  if (unit.statuses.poison > 0) active.push(['poison', unit.statuses.poison]);
  if (unit.statuses.stun > 0) active.push(['stun', '']);
  if (unit.statuses.shield > 0) active.push(['shield', unit.statuses.shield]);
  if (unit.statuses.rally > 0) active.push(['rally', unit.statuses.rally]);
  if (!active.length) return;
  ctx.font = `bold 10px ${UI_FONT}`;
  const widths = active.map(([s, v]) => ctx.measureText(STATUS_STYLE[s][0] + (v !== '' ? ' ' + v : '')).width + 12);
  let x = alignCenter ? cx - widths.reduce((a, b) => a + b + 4, -4) / 2 : cx;
  active.forEach(([s, v], i) => {
    ctx.fillStyle = 'rgba(12,10,26,0.85)';
    roundRectPath(ctx, x, y, widths[i], 15, 7);
    ctx.fill();
    ctx.strokeStyle = STATUS_STYLE[s][1];
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, x, y, widths[i], 15, 7);
    ctx.stroke();
    text(ctx, STATUS_STYLE[s][0] + (v !== '' ? ' ' + v : ''), x + widths[i] / 2, y + 11.5, 10,
      STATUS_STYLE[s][1], { align: 'center', bold: true });
    x += widths[i] + 4;
  });
}

// --- Battle screen ---------------------------------------------------------

function drawInitiativeStrip(ctx, state, time) {
  const battle = state.battle;
  const ui = state.ui;
  panelBox(ctx, 18, 64, 792, 56, 'rgba(20,16,40,0.85)');
  text(ctx, 'TURN', 34, 88, 13, '#c9bde0', { bold: true });
  text(ctx, 'ORDER', 34, 105, 13, '#c9bde0', { bold: true });
  const active = activeUnit(battle);
  const order = battle.queue
    .map((id) => unitById(battle, id))
    .filter((u) => u && u.alive);
  // Show from the active unit onward, wrapping into next round's order.
  const startIdx = Math.max(0, order.findIndex((u) => active && u.id === active.id));
  const shown = [...order.slice(startIdx), ...order.slice(0, startIdx)].slice(0, 12);
  shown.forEach((unit, i) => {
    const cx = 116 + i * 52;
    const cy = 92;
    const isActive = active && unit.id === active.id;
    if (isActive) {
      const pulse = 0.6 + 0.4 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(255,214,110,${pulse.toFixed(3)})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, cy, 23, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = unit.acted && !isActive ? 0.45 : 1;
    drawPortrait(ctx, unit, cx, cy, 19, time);
    ctx.globalAlpha = 1;
    // Mini HP arc under portrait.
    ctx.fillStyle = 'rgba(10,8,20,0.8)';
    ctx.fillRect(cx - 16, cy + 21, 32, 5);
    ctx.fillStyle = unit.hp / unit.maxHp > 0.35 ? '#6fd65a' : '#ff7a5c';
    ctx.fillRect(cx - 16, cy + 21, 32 * Math.max(0, unit.hp / unit.maxHp), 5);
  });
  text(ctx, `ROUND ${battle.round}`, 794, 100, 15.5, '#f3d27a',
    { align: 'right', bold: true, serif: true });
}

function drawBoard(ctx, state, time) {
  const battle = state.battle;
  const ui = state.ui;
  const { boardX, boardY, tile } = LAYOUT;
  // Wooden frame with brass corners.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  const frame = ctx.createLinearGradient(boardX, boardY, boardX, boardY + tile * 8);
  frame.addColorStop(0, '#5a4026');
  frame.addColorStop(1, '#38260f');
  ctx.fillStyle = frame;
  roundRectPath(ctx, boardX - 9, boardY - 9, tile * 12 + 18, tile * 8 + 18, 14);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#c9a24b';
  ctx.lineWidth = 2.4;
  roundRectPath(ctx, boardX - 9, boardY - 9, tile * 12 + 18, tile * 8 + 18, 14);
  ctx.stroke();

  ctx.save();
  roundRectPath(ctx, boardX, boardY, tile * 12, tile * 8, 6);
  ctx.clip();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) {
    drawTerrainTile(ctx, battle.grid[y][x], boardX + x * tile, boardY + y * tile, tile, x, y, time);
  }

  const active = activeUnit(battle);
  const selected = ui.selectedId ? unitById(battle, ui.selectedId) : active;
  const playerTurn = active && active.side === 'hero' && !battle.over;

  // Move-range overlay (blue) for the active hero.
  if (playerTurn && ui.mode !== 'skill' && ui.reachable && !active.moved) {
    for (const node of ui.reachable.values()) {
      if (node.x === active.x && node.y === active.y) continue;
      const px = boardX + node.x * tile, py = boardY + node.y * tile;
      ctx.fillStyle = 'rgba(70,150,255,0.34)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(140,200,255,0.85)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
    }
  }
  // Attack-range overlay (red) from the active hero's tile.
  if (playerTurn && ui.mode !== 'skill') {
    const [lo, hi] = effectiveRange(battle, active);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) {
      const d = Math.abs(x - active.x) + Math.abs(y - active.y);
      if (d < lo || d > hi) continue;
      const px = boardX + x * tile, py = boardY + y * tile;
      ctx.fillStyle = 'rgba(255,70,60,0.20)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
      ctx.strokeStyle = 'rgba(255,120,105,0.55)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
    }
  }
  // Skill targeting overlay (violet area + aim ring).
  if (playerTurn && ui.mode === 'skill' && active.skill) {
    const skill = SKILLS[active.skill];
    const [lo, hi] = skill.range;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) {
      const d = Math.abs(x - active.x) + Math.abs(y - active.y);
      if (d < lo || d > hi) continue;
      const px = boardX + x * tile, py = boardY + y * tile;
      ctx.fillStyle = 'rgba(178,110,255,0.16)';
      ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
    }
    const aim = ui.skillAim || ui.hover;
    if (aim) {
      for (const t of skillTiles(battle, active, active.skill, aim.x, aim.y)) {
        const px = boardX + t.x * tile, py = boardY + t.y * tile;
        ctx.fillStyle = 'rgba(190,90,255,0.45)';
        ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
        ctx.strokeStyle = '#e2b6ff';
        ctx.lineWidth = 2.6;
        ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5);
      }
    }
  }
  // Path preview dots to the hovered move tile.
  if (playerTurn && ui.hover && ui.reachable && !active.moved) {
    const node = ui.reachable.get(key(ui.hover.x, ui.hover.y));
    if (node && node.path.length > 1) {
      ctx.fillStyle = '#ffe9b0';
      for (const step of node.path.slice(1)) {
        const c = tileCenter(step.x, step.y);
        ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,10,0.8)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }
  // Hover tile.
  if (ui.hover) {
    const px = boardX + ui.hover.x * tile, py = boardY + ui.hover.y * tile;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(px + 2, py + 2, tile - 4, tile - 4);
  }
  // Terrain labels on special tiles.
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) {
    const ch = battle.grid[y][x];
    if (!'FHTRB*'.includes(ch)) continue;
    const label = TERRAIN[ch].name.toUpperCase();
    ctx.font = `bold 9.5px ${UI_FONT}`;
    const w = ctx.measureText(label).width + 9;
    const px = boardX + x * tile + 3, py = boardY + y * tile + tile - 15;
    ctx.fillStyle = 'rgba(12,14,10,0.62)';
    roundRectPath(ctx, px, py, w, 12.5, 6);
    ctx.fill();
    text(ctx, label, px + w / 2, py + 9.5, 9.5, 'rgba(255,244,214,0.92)',
      { align: 'center', bold: true });
  }

  // Units, back row first so front figures overlap naturally.
  const sorted = [...battle.units].filter((u) => u.alive || u.deathT > 0)
    .sort((a, b) => a.ry - b.ry);
  for (const unit of sorted) {
    const c = tileCenter(unit.rx, unit.ry);
    const baseY = c.y + tile * 0.36;
    // Side ring.
    ctx.strokeStyle = unit.side === 'hero' ? 'rgba(243,210,122,0.95)' : 'rgba(255,110,90,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(c.x, baseY + 3, 27, 9.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (active && unit.id === active.id && !battle.over) {
      const pulse = 0.55 + 0.45 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(255,230,160,${pulse.toFixed(3)})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(c.x, baseY + 3, 33, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffe9b0';
      const bobY = baseY - 108 + Math.sin(time * 4) * 3;
      ctx.beginPath();
      ctx.moveTo(c.x - 9, bobY); ctx.lineTo(c.x + 9, bobY); ctx.lineTo(c.x, bobY + 11);
      ctx.closePath(); ctx.fill();
    }
    if (selected && unit.id === selected.id && (!active || unit.id !== active.id)) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(c.x, baseY + 3, 31, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Target marker on the forecast defender.
    if (ui.previewTargetId === unit.id) {
      ctx.strokeStyle = '#ff5a4a';
      ctx.lineWidth = 3.4;
      const r = 30 + Math.sin(time * 6) * 2.5;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(c.x + sx * r, c.y - 18 + sy * r * 0.62);
        ctx.lineTo(c.x + sx * (r - 11), c.y - 18 + sy * r * 0.62);
        ctx.moveTo(c.x + sx * r, c.y - 18 + sy * r * 0.62);
        ctx.lineTo(c.x + sx * r, c.y - 18 + sy * (r * 0.62 - 11));
        ctx.stroke();
      }
    }
    if (playerTurn && ui.mode !== 'skill' && unit.side === 'enemy' && unit.alive &&
        ui.previewTargetId !== unit.id) {
      const [rlo, rhi] = effectiveRange(battle, active);
      const rd = Math.abs(unit.x - active.x) + Math.abs(unit.y - active.y);
      if (rd >= rlo && rd <= rhi) {
        const bobC = Math.sin(time * 5 + unit.id) * 2.5;
        ctx.fillStyle = '#ff5a4a';
        ctx.beginPath();
        ctx.moveTo(c.x - 8, baseY - 112 + bobC);
        ctx.lineTo(c.x + 8, baseY - 112 + bobC);
        ctx.lineTo(c.x, baseY - 100 + bobC);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    let drawX = c.x, drawY = baseY;
    if (unit.lunge) {
      const t = Math.sin(Math.min(1, unit.lunge.t) * Math.PI);
      drawX += unit.lunge.dx * 20 * t;
      drawY += unit.lunge.dy * 13 * t;
    }
    ctx.globalAlpha = unit.deathT > 0 ? Math.max(0, unit.deathT) : 1;
    drawUnitFigure(ctx, unit, drawX, drawY, unit.isBoss ? 0.94 : unit.cls === 'brute' ? 0.86 : 0.78,
      time, { flip: unit.side === 'enemy', grey: unit.acted && unit.side === 'hero' && (!active || unit.id !== active.id) });
    ctx.globalAlpha = 1;
    if (!unit.alive) continue;
    // Level badge + HP bar + statuses.
    const badge = `Lv${unit.level}`;
    ctx.font = `bold 10.5px ${UI_FONT}`;
    const bw = ctx.measureText(badge).width + 10;
    ctx.fillStyle = unit.side === 'hero' ? 'rgba(90,64,16,0.92)' : 'rgba(90,26,20,0.92)';
    roundRectPath(ctx, c.x - 30, baseY - 106, bw, 15, 7);
    ctx.fill();
    ctx.strokeStyle = unit.side === 'hero' ? '#f3d27a' : '#ff9a7a';
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, c.x - 30, baseY - 106, bw, 15, 7);
    ctx.stroke();
    text(ctx, badge, c.x - 30 + bw / 2, baseY - 94.5, 10.5, '#fff4d6',
      { align: 'center', bold: true });
    statusChips(ctx, unit, c.x, baseY - 124);
    hpBar(ctx, c.x - 27, baseY + 9, 54, 12, unit.hp, unit.maxHp);
  }

  // Particles and floating combat text.
  for (const p of ui.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of ui.floaters) {
    const rise = f.t * 44;
    const alpha = f.t < 0.15 ? f.t / 0.15 : Math.max(0, 1 - (f.t - 0.55) / 0.6);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const scale = f.big ? 1 + Math.max(0, 0.5 - f.t) * 0.9 : 1;
    text(ctx, f.text, f.x, f.y - rise, (f.big ? 30 : 21) * scale, f.color,
      { align: 'center', bold: true, shadow: true, serif: f.big });
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawSidePanel(ctx, state, time) {
  const battle = state.battle;
  const ui = state.ui;
  const x = LAYOUT.panelX, w = LAYOUT.panelW;
  panelBox(ctx, x, 64, w, 648);
  const active = activeUnit(battle);
  const selected = (ui.selectedId && unitById(battle, ui.selectedId)) || active;
  let y = 82;

  if (selected) {
    drawPortrait(ctx, selected, x + 52, y + 40, 40, time);
    text(ctx, selected.name, x + 108, y + 26, 24, '#fff4d6', { bold: true, serif: true });
    text(ctx, `${selected.title} · Lv${selected.level}${selected.isBoss ? ` · Phase ${selected.phase === 1 ? 'I' : 'II'}` : ''}`,
      x + 108, y + 49, 15.5, selected.side === 'hero' ? '#f3d27a' : '#ff9a7a', { bold: true });
    hpBar(ctx, x + 108, y + 58, 300, 17, selected.hp, selected.maxHp);
    statusChips(ctx, selected, x + 108, y + 82, false);
    y += 112;
    // Stat grid.
    const stats = [
      ['ATK', selected.atk + (selected.statuses.rally > 0 ? 2 : 0)],
      ['DEF', selected.def], ['SPD', selected.spd], ['MOV', selected.mov],
      ['RANGE', selected.range[0] === selected.range[1]
        ? `${selected.range[0]}` : `${selected.range[0]}–${selected.range[1]}`],
      ['CRIT', `${selected.crit}%`],
    ];
    stats.forEach(([label, value], i) => {
      const sx = x + 22 + (i % 3) * 138;
      const sy = y + Math.floor(i / 3) * 46;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRectPath(ctx, sx, sy, 126, 40, 8);
      ctx.fill();
      text(ctx, label, sx + 12, sy + 17, 12, '#c9bde0', { bold: true });
      text(ctx, String(value), sx + 114, sy + 31, 23, '#ffffff',
        { align: 'right', bold: true });
    });
    y += 100;
    if (selected.skill) {
      const skill = SKILLS[selected.skill];
      const ready = selected.cd <= 0;
      ctx.fillStyle = ready ? 'rgba(127,227,255,0.13)' : 'rgba(255,255,255,0.05)';
      roundRectPath(ctx, x + 22, y, w - 44, 58, 9);
      ctx.fill();
      ctx.strokeStyle = ready ? 'rgba(127,227,255,0.7)' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, x + 22, y, w - 44, 58, 9);
      ctx.stroke();
      text(ctx, `✦ ${skill.name}`, x + 36, y + 24, 18, ready ? '#bdefff' : '#9a92b8', { bold: true });
      text(ctx, ready ? 'READY' : `Cooldown ${selected.cd}`, x + w - 36, y + 24, 14,
        ready ? '#8fe870' : '#c9bde0', { align: 'right', bold: true });
      wrapText(ctx, skill.text, x + 36, y + 45, w - 72, 14.5, '#e6dcf5');
      y += 70;
    }
  }

  // Forecast box or terrain/legend box.
  const previewTarget = ui.previewTargetId ? unitById(battle, ui.previewTargetId) : null;
  if (active && previewTarget && previewTarget.alive && active.side === 'hero') {
    const f = forecastAttack(battle, active, previewTarget);
    panelBox(ctx, x + 16, y, w - 32, 176, 'rgba(64,22,26,0.92)', 'rgba(255,140,110,0.75)');
    text(ctx, '⚔ ATTACK FORECAST', x + 34, y + 30, 18, '#ffb59a', { bold: true });
    text(ctx, `${active.name.split(' ')[0]} → ${previewTarget.name}`, x + w - 34, y + 30, 15,
      '#ffe9d6', { align: 'right', bold: true });
    const cells = [
      ['HIT', `${f.hit}%`, f.hit >= 80 ? '#8fe870' : f.hit >= 55 ? '#ffd166' : '#ff9a7a'],
      ['DAMAGE', `${f.dmg}`, '#ffffff'],
      ['CRIT', `${f.crit}%`, '#ffd166'],
    ];
    cells.forEach(([label, value, color], i) => {
      const cx = x + 34 + i * 132;
      text(ctx, label, cx, y + 58, 12.5, '#e8b8a8', { bold: true });
      text(ctx, value, cx, y + 94, 36, color, { bold: true, serif: true });
    });
    if (f.lethal) {
      ctx.fillStyle = '#c93a2e';
      roundRectPath(ctx, x + w - 128, y + 44, 94, 26, 8);
      ctx.fill();
      text(ctx, 'LETHAL', x + w - 81, y + 62, 16, '#ffffff', { align: 'center', bold: true });
    }
    let ly = y + 118;
    if (f.counter) {
      text(ctx, `Counter: ${f.counter.hit}% hit · ${f.counter.dmg} dmg · ${f.counter.crit}% crit`,
        x + 34, ly, 15, '#ffd9c9', { bold: true });
      ly += 21;
    } else {
      text(ctx, 'No counterattack — out of their range.', x + 34, ly, 15, '#bde8c8', { bold: true });
      ly += 21;
    }
    text(ctx, f.reasons.length ? f.reasons.join(' · ') : 'Open ground — no terrain modifiers.',
      x + 34, ly, 14, '#e6dcf5');
    y += 188;
    button(ctx, ui, 'confirm-attack', x + 22, y, w - 44, 54,
      `Strike ${previewTarget.name.split(' ')[0]} — ${f.hit}% for ${f.dmg}`,
      { primary: true, size: 20 });
    y += 66;
  } else {
    // Terrain inspector + legend.
    const focus = ui.hover || (selected ? { x: selected.x, y: selected.y } : { x: 0, y: 0 });
    const t = terrainAt(battle, focus.x, focus.y);
    const occupant = battle.units.find((u) => u.alive && u.x === focus.x && u.y === focus.y);
    panelBox(ctx, x + 16, y, w - 32, 92, 'rgba(26,34,52,0.92)', 'rgba(140,200,255,0.5)');
    text(ctx, `⛰ ${t.name.toUpperCase()}`, x + 34, y + 30, 18, '#bde8ff', { bold: true });
    text(ctx, occupant ? occupant.name : 'empty tile', x + w - 34, y + 30, 14.5,
      '#c9bde0', { align: 'right' });
    wrapText(ctx, `${t.note}. Move cost ${t.move >= 99 ? '—' : t.move}` +
      (t.range ? `, ranged units +${t.range} range here.` : '.'),
      x + 34, y + 56, w - 68, 15.5, '#e6dcf5');
    y += 104;
    // Legend chips.
    const legend = [
      ['rgba(70,150,255,0.85)', 'Move'],
      ['rgba(255,80,65,0.9)', 'Range'],
      ['rgba(190,90,255,0.9)', 'Skill'],
      ['#f3d27a', 'Active'],
    ];
    legend.forEach(([color, label], i) => {
      const lx = x + 24 + i * 104;
      const ly = y;
      ctx.fillStyle = color;
      roundRectPath(ctx, lx, ly, 22, 16, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, lx, ly, 22, 16, 4);
      ctx.stroke();
      text(ctx, label, lx + 27, ly + 14, 13.5, '#e6dcf5', { bold: true });
    });
    y += 34;
  }

  // Action buttons for the active hero.
  const playerTurn = active && active.side === 'hero' && !battle.over && !ui.animating;
  if (active && active.side === 'hero' && !battle.over) {
    const skill = active.skill ? SKILLS[active.skill] : null;
    const skillReady = skill && active.cd <= 0;
    button(ctx, ui, 'skill', x + 22, y, 196, 56,
      ui.mode === 'skill' ? '✦ Aiming…' : `✦ ${skill ? skill.name : 'Skill'}`,
      { size: 17.5, disabled: !playerTurn || !skillReady,
        sub: skillReady ? 'click a target tile' : skill ? `cooldown ${active.cd}` : '' });
    button(ctx, ui, 'wait', x + 230, y, 92, 56, 'Wait', { size: 19, disabled: !playerTurn });
    button(ctx, ui, 'undo', x + 334, y, 82, 56, 'Undo',
      { size: 17, disabled: !playerTurn || !ui.canUndo });
    y += 68;
    if (!previewTarget) text(ctx, ui.mode === 'skill'
      ? 'Click a violet tile to unleash the skill. Esc cancels.'
      : active.moved
        ? 'Click a red-ringed enemy to preview, then Strike. Or Wait.'
        : 'Blue tiles: move. Red tiles: attack range. Click an enemy to preview.',
      x + w / 2, y + 6, 14.5, '#c9bde0', { align: 'center' });
    if (!previewTarget) y += 26;
  } else if (active && active.side === 'enemy' && !battle.over) {
    text(ctx, `Enemy turn — ${active.name} is moving…`, x + w / 2, y + 22, 17,
      '#ff9a7a', { align: 'center', bold: true });
    y += 44;
  }

  // Battle log tail (hidden while the forecast panel needs the room).
  if (y > 596) return;
  const logY = 712 - 16 - 4 * 19;
  text(ctx, 'BATTLE LOG', x + 24, logY - 8, 12, '#9a92b8', { bold: true });
  battle.log.slice(-4).forEach((line, i) => {
    text(ctx, '· ' + line, x + 24, logY + 14 + i * 19, 14, i === 3 ? '#f6ecd2' : '#b8add4');
  });
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight = size + 5) {
  ctx.font = `${size}px ${UI_FONT}`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, x, cy, size, color);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) text(ctx, line, x, cy, size, color);
  return cy;
}

function drawTopBar(ctx, state, time) {
  const ui = state.ui;
  const battle = state.battle;
  panelBox(ctx, 18, 10, 1244, 46, 'rgba(18,14,38,0.9)');
  text(ctx, 'STARFALL BANNER', 36, 41, 23, '#f3d27a', { bold: true, serif: true, shadow: true });
  if (battle) {
    text(ctx, battle.levelName, 330, 41, 19, '#e6dcf5', { bold: true, serif: true });
    // Objective pill, centered over the board.
    const label = `⚑ ${battle.objective.text}`;
    ctx.font = `bold 17px ${UI_FONT}`;
    const w = ctx.measureText(label).width + 36;
    const px = 414 - w / 2;
    const grad = ctx.createLinearGradient(px, 16, px, 50);
    grad.addColorStop(0, '#8a2f35');
    grad.addColorStop(1, '#5e1d26');
    ctx.fillStyle = grad;
    roundRectPath(ctx, px, 16, w, 34, 17);
    ctx.fill();
    ctx.strokeStyle = '#f3d27a';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, px, 16, w, 34, 17);
    ctx.stroke();
    text(ctx, label, 414, 39, 17, '#fff4d6', { align: 'center', bold: true });
    const foes = battle.units.filter((u) => u.alive && u.side === 'enemy').length;
    const heroes = battle.units.filter((u) => u.alive && u.side === 'hero').length;
    text(ctx, `Heroes ${heroes} · Foes ${foes}`, 1030, 41, 16.5, '#c9bde0',
      { align: 'right', bold: true });
  }
  button(ctx, ui, 'mute', 1052, 16, 58, 34, ui.muted ? '♪✕' : '♪', { size: 17 });
  button(ctx, ui, 'help', 1118, 16, 58, 34, '?', { size: 18 });
  button(ctx, ui, 'pause', 1184, 16, 62, 34, '❚❚', { size: 15 });
}

function drawBossBar(ctx, state) {
  const boss = state.battle.units.find((u) => u.isBoss && u.alive);
  if (!boss) return;
  const x = 174, w = 480, y = LAYOUT.boardY + 10;
  panelBox(ctx, x, y, w, 52, 'rgba(40,16,30,0.9)', 'rgba(255,207,92,0.8)');
  text(ctx, `☠ ${boss.title.toUpperCase()}`, x + (boss.phase === 2 ? w / 2 - 34 : w / 2), y + 21, 16, '#ffcf5c',
    { align: 'center', bold: true, serif: true });
  hpBar(ctx, x + 18, y + 28, w - 36, 15, boss.hp, boss.maxHp);
  if (boss.phase === 2) {
    ctx.fillStyle = '#c93a2e';
    roundRectPath(ctx, x + w - 92, y + 6, 80, 20, 9);
    ctx.fill();
    text(ctx, 'PHASE II', x + w - 52, y + 20.5, 13, '#ffffff', { align: 'center', bold: true });
  }
}

function drawBannerOverlay(ctx, state, time) {
  const banner = state.ui.banner;
  if (!banner || time > banner.until) return;
  const remain = banner.until - time;
  const alpha = Math.min(1, remain / 0.5, (banner.dur - remain) / 0.3 + 0.2);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  const y = 300;
  const grad = ctx.createLinearGradient(0, y - 52, 0, y + 52);
  grad.addColorStop(0, 'rgba(20,14,44,0)');
  grad.addColorStop(0.25, 'rgba(20,14,44,0.88)');
  grad.addColorStop(0.75, 'rgba(20,14,44,0.88)');
  grad.addColorStop(1, 'rgba(20,14,44,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - 52, 828, 104);
  ctx.strokeStyle = 'rgba(243,210,122,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(60, y - 34); ctx.lineTo(768, y - 34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(60, y + 40); ctx.lineTo(768, y + 40); ctx.stroke();
  text(ctx, banner.text, 414, y + 8, 42, '#fff4d6',
    { align: 'center', bold: true, serif: true, shadow: true });
  if (banner.sub) {
    text(ctx, banner.sub, 414, y + 33, 17, '#f3d27a', { align: 'center', bold: true });
  }
  ctx.restore();
}

// --- Campaign / menu screen ------------------------------------------------

function drawCampaign(ctx, state, time) {
  const ui = state.ui;
  text(ctx, 'STARFALL BANNER', 44, 78, 58, '#fff4d6',
    { bold: true, serif: true, shadow: true });
  text(ctx, 'A turn-based tactics campaign beneath a falling star', 48, 108, 19,
    '#e8d8f5', { shadow: true });

  // Campaign map panel.
  panelBox(ctx, 40, 128, 724, 416);
  text(ctx, 'THE CAMPAIGN', 66, 166, 21, '#f3d27a', { bold: true, serif: true });
  text(ctx, state.campaignDone
    ? 'The Hollow Standard has fallen. Replay any battle, or test the company in Skirmish and Endless.'
    : 'Five battles. Initiative order, terrain and positioning decide them — not luck alone.',
    66, 190, 15, '#c9bde0');
  // Winding path of five nodes.
  const nodes = [
    { x: 122, y: 452 }, { x: 254, y: 356 }, { x: 386, y: 446 },
    { x: 514, y: 330 }, { x: 642, y: 420 },
  ];
  ctx.strokeStyle = 'rgba(243,210,122,0.5)';
  ctx.lineWidth = 3.4;
  ctx.setLineDash([9, 8]);
  ctx.beginPath();
  nodes.forEach((n, i) => {
    if (i === 0) ctx.moveTo(n.x, n.y);
    else {
      const prev = nodes[i - 1];
      ctx.quadraticCurveTo((prev.x + n.x) / 2, Math.min(prev.y, n.y) - 46, n.x, n.y);
    }
  });
  ctx.stroke();
  ctx.setLineDash([]);
  // Decorative terrain vignettes on the map.
  for (let i = 0; i < 26; i++) {
    const gx = 70 + hash2(i, 51) * 660;
    const gy = 216 + hash2(i, 57) * 300;
    if (nodes.some((n) => Math.abs(n.x - gx) < 56 && Math.abs(n.y - gy) < 56)) continue;
    const ch = ['F', 'H', 'F', '.', 'T'][i % 5];
    ctx.save();
    ctx.globalAlpha = 0.38;
    drawTerrainTile(ctx, ch, gx - 17, gy - 17, 34, i, i * 2, time);
    ctx.restore();
  }
  LEVELS.forEach((level, i) => {
    const n = nodes[i];
    const done = i < state.unlocked;
    const current = i === state.unlocked && !state.campaignDone;
    const locked = i > state.unlocked;
    const r = i === 4 ? 40 : 34;
    if (current) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      ctx.strokeStyle = `rgba(255,214,110,${(0.45 + pulse * 0.5).toFixed(3)})`;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(n.x, n.y, r + 9 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
    }
    const grad = ctx.createRadialGradient(n.x - 10, n.y - 12, 4, n.x, n.y, r + 4);
    if (locked) { grad.addColorStop(0, '#4a4460'); grad.addColorStop(1, '#262038'); }
    else if (i === 4) { grad.addColorStop(0, '#7a2f3a'); grad.addColorStop(1, '#3d1420'); }
    else { grad.addColorStop(0, '#c9963e'); grad.addColorStop(1, '#7a5518'); }
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = locked ? 'rgba(255,255,255,0.25)' : '#ffe9b0';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.stroke();
    const icon = done ? '✓' : locked ? '🔒' : ['⚔', '⚑', '🛡', '🌲', '☠'][i];
    text(ctx, icon, n.x, n.y + 11, i === 4 ? 34 : 28, '#fff4d6',
      { align: 'center', bold: true, shadow: true });
    text(ctx, level.name, n.x, n.y + r + 24, 16.5, locked ? '#8a82a8' : '#fff4d6',
      { align: 'center', bold: true, shadow: true });
    text(ctx, level.objective === 'rout' ? 'Rout the foe'
      : level.objective === 'seize' ? 'Seize the banner'
      : level.objective === 'survive' ? `Survive ${level.rounds} rounds`
      : 'Slay the boss',
      n.x, n.y + r + 44, 13.5, '#c9bde0', { align: 'center' });
    if (!locked) ui.buttons.push({ id: 'level-' + i, x: n.x - 62, y: n.y - r - 6, w: 124, h: r * 2 + 56 });
  });

  // Mode panel.
  panelBox(ctx, 788, 128, 452, 416);
  text(ctx, 'CHOOSE YOUR BATTLE', 814, 166, 21, '#f3d27a', { bold: true, serif: true });
  const nextLevel = LEVELS[Math.min(state.unlocked, 4)];
  button(ctx, ui, 'continue', 814, 186, 400, 74,
    state.campaignDone ? '⚔ Replay the Final Battle' : `⚔ Campaign — ${nextLevel.name}`,
    { primary: true, size: 20, sub: nextLevel.story });
  button(ctx, ui, 'skirmish', 814, 274, 400, 66, '🎲 Skirmish — Random Field',
    { size: 19, sub: 'A generated map, a fresh company, rout the foe' });
  button(ctx, ui, 'endless', 814, 352, 400, 66,
    `🌊 Endless Waves${state.bestWave ? ` — best: wave ${state.bestWave}` : ''}`,
    { size: 19, sub: 'Survive escalating waves; a boss every third' });
  button(ctx, ui, 'help', 814, 430, 400, 54, '? How to Play',
    { size: 18, sub: 'Controls, terrain and tactics' });
  text(ctx, 'Keyboard + mouse · works fully offline · M mute · H help',
    1014, 522, 13.5, '#9a92b8', { align: 'center' });

  // Roster cards along the bottom.
  state.rosterUnits.forEach((unit, i) => {
    const x = 40 + i * 202;
    const y = 560;
    panelBox(ctx, x, y, 192, 146, 'rgba(22,18,42,0.9)');
    drawPortrait(ctx, unit, x + 40, y + 44, 32, time);
    text(ctx, unit.name, x + 80, y + 34, 14.5, '#fff4d6', { bold: true, serif: true });
    text(ctx, unit.title, x + 80, y + 55, 12.5, '#f3d27a', { bold: true });
    text(ctx, `Lv${unit.level}`, x + 80, y + 74, 13, '#c9bde0', { bold: true });
    hpBar(ctx, x + 14, y + 88, 164, 13, unit.hp, unit.maxHp);
    text(ctx, `ATK ${unit.atk} · DEF ${unit.def} · SPD ${unit.spd} · MOV ${unit.mov}`,
      x + 96, y + 120, 12, '#e6dcf5', { align: 'center', bold: true });
    text(ctx, `✦ ${SKILLS[unit.skill].name}`, x + 96, y + 139, 13.5, '#bdefff',
      { align: 'center', bold: true });
  });
}

// --- End / council / help / pause overlays ---------------------------------

function dimScreen(ctx) {
  ctx.fillStyle = 'rgba(8,5,20,0.66)';
  ctx.fillRect(0, 0, W, H);
}

function drawEndScreen(ctx, state, time) {
  const ui = state.ui;
  const battle = state.battle;
  const victory = battle.result === 'victory';
  dimScreen(ctx);
  panelBox(ctx, 240, 78, 800, 564, 'rgba(24,19,48,0.96)',
    victory ? 'rgba(243,210,122,0.9)' : 'rgba(255,122,107,0.8)');
  text(ctx, victory ? '★ VICTORY ★' : '✕ DEFEAT ✕', 640, 152, 56,
    victory ? '#ffd66e' : '#ff8a76',
    { align: 'center', bold: true, serif: true, shadow: true });
  text(ctx, victory
    ? (state.mode === 'endless' ? `Wave ${state.endlessWave} cleared — the mist gathers again.`
      : battle.levelName + ' is yours. The banner still flies.')
    : 'The company falls back beneath the falling star. Regroup and try again.',
    640, 186, 18, '#e6dcf5', { align: 'center' });
  const heroesStanding = battle.units.filter((u) => u.alive && u.side === 'hero').length;
  const stats = [
    ['Rounds', battle.round], ['Foes felled', battle.kills],
    ['Damage dealt', battle.damageDealt], ['Heroes standing', `${heroesStanding}/6`],
  ];
  stats.forEach(([label, value], i) => {
    const x = 292 + i * 182;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRectPath(ctx, x, 208, 166, 76, 10);
    ctx.fill();
    text(ctx, String(value), x + 83, 250, 36, '#ffffff',
      { align: 'center', bold: true, serif: true });
    text(ctx, label.toUpperCase(), x + 83, 272, 12.5, '#c9bde0',
      { align: 'center', bold: true });
  });

  let y = 306;
  if (state.pendingBoons && state.pendingBoons.length) {
    const pending = state.pendingBoons[0];
    text(ctx, `LEVEL UP — ${pending.unit.name} reached Lv${pending.unit.level}. Choose a boon:`,
      640, y + 22, 19, '#bdefff', { align: 'center', bold: true });
    pending.choices.forEach((boon, i) => {
      const x = 292 + i * 238;
      panelBox(ctx, x, y + 38, 222, 158, 'rgba(30,42,72,0.95)', 'rgba(127,227,255,0.7)');
      drawPortrait(ctx, pending.unit, x + 111, y + 84, 30, time);
      text(ctx, boon.name, x + 111, y + 138, 18, '#fff4d6',
        { align: 'center', bold: true, serif: true });
      wrapTextCentered(ctx, boon.text, x + 111, y + 162, 192, 14.5, '#c9e8ff');
      ui.buttons.push({ id: 'boon-' + i, x, y: y + 38, w: 222, h: 158 });
    });
    y += 216;
  } else {
    // Roster summary row.
    text(ctx, 'THE COMPANY', 640, y + 22, 16, '#f3d27a',
      { align: 'center', bold: true, serif: true });
    battle.units.filter((u) => u.side === 'hero').forEach((unit, i) => {
      const x = 292 + i * 116;
      ctx.globalAlpha = unit.alive ? 1 : 0.45;
      drawPortrait(ctx, unit, x + 52, y + 76, 34, time);
      text(ctx, unit.name.split(' ')[0], x + 52, y + 130, 14, '#fff4d6',
        { align: 'center', bold: true });
      text(ctx, unit.alive ? `Lv${unit.level} · ${unit.hp} HP` : 'wounded',
        x + 52, y + 150, 12.5, '#c9bde0', { align: 'center' });
      ctx.globalAlpha = 1;
    });
    y += 176;
  }

  const hasNext = victory && state.mode === 'campaign' && state.levelIndex < 4;
  const hasWave = victory && state.mode === 'endless';
  if (hasNext || hasWave) {
    button(ctx, ui, 'next', 392, y + 6, 496, 60,
      hasWave ? `🌊 Face Wave ${state.endlessWave + 1}` : '⚔ War Council → Next Battle',
      { primary: true, size: 21 });
    y += 76;
  }
  button(ctx, ui, 'retry', 392, y + 6, 238, 54, '↻ Replay Battle', { size: 18 });
  button(ctx, ui, 'menu', 650, y + 6, 238, 54, '⚑ Campaign Map', { size: 18 });
}

function wrapTextCentered(ctx, str, cx, y, maxWidth, size, color) {
  ctx.font = `${size}px ${UI_FONT}`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, cx, cy, size, color, { align: 'center' });
      line = word;
      cy += size + 5;
    } else line = test;
  }
  if (line) text(ctx, line, cx, cy, size, color, { align: 'center' });
}

function drawCouncil(ctx, state, time) {
  const ui = state.ui;
  dimScreen(ctx);
  panelBox(ctx, 190, 120, 900, 480, 'rgba(24,19,48,0.97)');
  text(ctx, '⚑ THE WAR COUNCIL ⚑', 640, 192, 40, '#ffd66e',
    { align: 'center', bold: true, serif: true, shadow: true });
  text(ctx, `Before ${LEVELS[state.levelIndex + 1].name}: choose one preparation for the company.`,
    640, 226, 18, '#e6dcf5', { align: 'center' });
  state.councilChoices.forEach((choice, i) => {
    const x = 238 + i * 282;
    const hover = ui.hoverPoint && ui.hoverPoint.x >= x && ui.hoverPoint.x <= x + 266 &&
      ui.hoverPoint.y >= 262 && ui.hoverPoint.y <= 262 + 252;
    panelBox(ctx, x, 262, 266, 252,
      hover ? 'rgba(52,42,92,0.97)' : 'rgba(30,25,58,0.97)',
      hover ? '#ffe9b0' : 'rgba(243,210,122,0.6)');
    text(ctx, choice.icon, x + 133, 352, 62, '#f3d27a', { align: 'center', shadow: true });
    text(ctx, choice.name, x + 133, 398, 23, '#fff4d6',
      { align: 'center', bold: true, serif: true });
    wrapTextCentered(ctx, choice.text, x + 133, 430, 226, 16, '#d8cdf0');
    ui.buttons.push({ id: 'council-' + i, x, y: 262, w: 266, h: 252 });
  });
  text(ctx, 'The choice is permanent for this campaign.', 640, 562, 15, '#9a92b8',
    { align: 'center' });
}

function drawHelp(ctx, state) {
  const ui = state.ui;
  dimScreen(ctx);
  panelBox(ctx, 170, 60, 940, 600, 'rgba(22,18,44,0.97)');
  text(ctx, 'HOW TO PLAY', 640, 118, 38, '#ffd66e',
    { align: 'center', bold: true, serif: true, shadow: true });
  const left = [
    ['Goal', 'Win each battle by its objective: rout the foe, seize the banner tile, survive the rounds, or slay Vex.'],
    ['Turn order', 'Units act in initiative order (fastest first) — the queue at the top shows who is next.'],
    ['Move & strike', 'Blue tiles are movement (terrain costs apply). Red tiles are attack range. Click an enemy to see the forecast — hit %, damage, crit and counter — then Strike.'],
    ['Skills', 'Each hero has a signature skill on cooldown: rally, piercing volley, chain lightning, dawn mend, venom strike, mortar. Violet tiles show the area.'],
    ['Flanking', 'Attack a foe with an ally beside it: +10 hit and +25 crit. The rogue loves this.'],
  ];
  let y = 152;
  for (const [title, body] of left) {
    text(ctx, title, 214, y, 18, '#f3d27a', { bold: true, serif: true });
    y = wrapText(ctx, body, 214, y + 24, 400, 15, '#e6dcf5') + 30;
  }
  text(ctx, 'TERRAIN', 664, 152, 18, '#f3d27a', { bold: true, serif: true });
  const terrainRows = [
    ['Meadow / Road', 'open · road: -5 evade'],
    ['Forest', '+20 evade, +1 def, move 2'],
    ['Hill', '+10 evade, +1 def, +1 range'],
    ['Fort', '+15 evade, +2 def, heals 6'],
    ['River / Bridge', 'impassable · bridge crosses'],
    ['Banner', 'seize it to win'],
  ];
  terrainRows.forEach(([name, note], i) => {
    text(ctx, name, 664, 186 + i * 30, 15.5, '#fff4d6', { bold: true });
    text(ctx, note, 1066, 186 + i * 30, 15, '#c9bde0', { align: 'right' });
  });
  text(ctx, 'KEYS', 664, 392, 18, '#f3d27a', { bold: true, serif: true });
  const keys = [
    'Click — select / move / preview attack',
    'S — skill targeting · Space / W — wait',
    'U — undo move · Tab — inspect next unit',
    'Esc — cancel / pause · H — help · M — mute',
    'R — restart battle (from pause)',
  ];
  keys.forEach((line, i) => text(ctx, line, 664, 422 + i * 27, 15.5, '#e6dcf5'));
  text(ctx, 'Misses explain themselves: “MISS — forest cover” means the trees saved them.',
    640, 588, 15.5, '#bdefff', { align: 'center' });
  button(ctx, ui, 'close-help', 530, 602, 220, 46, 'Back to Battle', { primary: true, size: 18 });
}

function drawPause(ctx, state) {
  const ui = state.ui;
  dimScreen(ctx);
  panelBox(ctx, 440, 170, 400, 380, 'rgba(24,19,48,0.97)');
  text(ctx, '❚❚ PAUSED', 640, 240, 38, '#ffd66e',
    { align: 'center', bold: true, serif: true, shadow: true });
  button(ctx, ui, 'resume', 490, 272, 300, 56, '▶ Resume', { primary: true, size: 20 });
  button(ctx, ui, 'restart', 490, 342, 300, 56, '↻ Restart Battle', { size: 19 });
  button(ctx, ui, 'help', 490, 412, 300, 56, '? How to Play', { size: 19 });
  button(ctx, ui, 'menu', 490, 482, 300, 56, '⚑ Campaign Map', { size: 19 });
}

// --- Scene entry point -----------------------------------------------------

export function drawScene(ctx, state, time) {
  const ui = state.ui;
  ui.buttons = [];
  ctx.save();
  if (ui.shake > 0.01) {
    const s = ui.shake * ui.shake * 14;
    ctx.translate(Math.sin(time * 71) * s, Math.cos(time * 83) * s * 0.7);
  }
  drawBackdrop(ctx, W, H, time);
  if (state.screen === 'campaign') {
    drawCampaign(ctx, state, time);
  } else if (state.battle) {
    drawTopBar(ctx, state, time);
    drawInitiativeStrip(ctx, state, time);
    drawBoard(ctx, state, time);
    drawBossBar(ctx, state);
    drawSidePanel(ctx, state, time);
    // Bottom hint bar under the board.
    panelBox(ctx, 18, 664, 792, 48, 'rgba(20,16,40,0.85)');
    const active = activeUnit(state.battle);
    const hint = state.battle.over
      ? 'Battle decided.'
      : active && active.side === 'hero'
        ? `${active.name}'s turn — blue: move · red: attack range · click a foe for the forecast · S skill · Space wait`
        : 'Enemy turn — watch their positioning; counters punish careless range.';
    text(ctx, hint, 414, 694, 15.5, '#e6dcf5', { align: 'center', bold: true });
    drawBannerOverlay(ctx, state, time);
    if (state.screen === 'victory' || state.screen === 'defeat') drawEndScreen(ctx, state, time);
    if (state.screen === 'council') drawCouncil(ctx, state, time);
  }
  if (ui.help) drawHelp(ctx, state);
  else if (ui.paused && state.screen === 'battle') drawPause(ctx, state);
  drawVignette(ctx, W, H);
  ctx.restore();
}

export { HERO_CLASSES };
