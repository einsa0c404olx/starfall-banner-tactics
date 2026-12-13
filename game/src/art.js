// art.js — every pixel is drawn with canvas paths and gradients: the dusk
// backdrop (moon, layered mountains, mist, fireflies), textured terrain
// tiles (meadow, pine forest, hill, river, bridge, fort, road, banner),
// and large readable unit figures whose silhouettes differ by class —
// banner knight, longbow, storm staff, dawn halo, twin daggers, mortar
// pack, and the horned Hollow Standard. No images, no flat silhouettes:
// each figure gets a ground shadow, gradient cloth, rim light and gear.

export function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

// --- Backdrop: starfall dusk ---------------------------------------------

export function drawBackdrop(ctx, W, H, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#171233');
  sky.addColorStop(0.42, '#33255c');
  sky.addColorStop(0.72, '#7a3f5e');
  sky.addColorStop(1, '#c96f3f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars, twinkling deterministically.
  for (let i = 0; i < 130; i++) {
    const sx = hash2(i, 7) * W;
    const sy = hash2(i, 13) * H * 0.55;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.9 + i * 1.7));
    ctx.fillStyle = `rgba(255,244,214,${(0.75 * tw).toFixed(3)})`;
    const s = hash2(i, 21) > 0.88 ? 2.4 : 1.3;
    ctx.fillRect(sx, sy, s, s);
  }
  // A falling star streaking over the field.
  const fall = (time * 0.07) % 1.4;
  if (fall < 1) {
    const fx = W * (0.15 + fall * 0.55), fy = 40 + fall * 150;
    const grad = ctx.createLinearGradient(fx, fy, fx - 90, fy - 34);
    grad.addColorStop(0, 'rgba(255,236,180,0.95)');
    grad.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - 90, fy - 34); ctx.stroke();
  }
  // Moon with halo, top right.
  const mx = W - 120, my = 74;
  const halo = ctx.createRadialGradient(mx, my, 8, mx, my, 92);
  halo.addColorStop(0, 'rgba(255,238,196,0.5)');
  halo.addColorStop(1, 'rgba(255,238,196,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(mx - 92, my - 92, 184, 184);
  ctx.fillStyle = '#f7ead0';
  ctx.beginPath(); ctx.arc(mx, my, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(190,165,120,0.5)';
  for (const [dx, dy, r] of [[-9, -6, 6], [8, 9, 4.5], [12, -11, 3.4]]) {
    ctx.beginPath(); ctx.arc(mx + dx, my + dy, r, 0, Math.PI * 2); ctx.fill();
  }
  // Layered mountain ridges.
  const ridge = (baseY, amp, color, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 32) {
      const y = baseY - Math.abs(Math.sin(x * 0.006 + seed)) * amp -
        hash2(Math.floor(x / 32), seed) * amp * 0.45;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  ridge(300, 120, 'rgba(46,32,84,0.75)', 3);
  ridge(400, 110, 'rgba(34,24,64,0.88)', 9);
  ridge(520, 90, 'rgba(24,17,46,0.96)', 17);
  // Drifting mist bands.
  for (let i = 0; i < 4; i++) {
    const y = 150 + i * 130 + Math.sin(time * 0.25 + i * 2) * 8;
    const mist = ctx.createLinearGradient(0, y - 26, 0, y + 26);
    mist.addColorStop(0, 'rgba(210,200,240,0)');
    mist.addColorStop(0.5, 'rgba(210,200,240,0.10)');
    mist.addColorStop(1, 'rgba(210,200,240,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, y - 26, W, 52);
  }
  // Fireflies.
  for (let i = 0; i < 36; i++) {
    const fx = (hash2(i, 31) * W + Math.sin(time * 0.6 + i * 2.3) * 22 + W) % W;
    const fy = 120 + hash2(i, 37) * (H - 170) + Math.cos(time * 0.8 + i * 1.9) * 13;
    const glow = 0.3 + 0.7 * Math.abs(Math.sin(time * 1.6 + i * 2.7));
    ctx.fillStyle = `rgba(255,214,110,${(0.65 * glow).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(fx, fy, 1.9, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawVignette(ctx, W, H) {
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(8,5,20,0)');
  v.addColorStop(1, 'rgba(8,5,20,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// --- Terrain tiles ---------------------------------------------------------

function speckle(ctx, px, py, size, x, y, count, color, alpha) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const sx = px + hash2(x * 31 + i, y * 17 + i * 3) * size;
    const sy = py + hash2(x * 13 + i * 7, y * 29 + i) * size;
    ctx.globalAlpha = alpha * (0.5 + hash2(i, x + y) * 0.5);
    ctx.fillRect(sx, sy, 2.2, 2.2);
  }
  ctx.globalAlpha = 1;
}

function pineTree(ctx, cx, baseY, h, tone) {
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(cx - 2.4, baseY - h * 0.22, 4.8, h * 0.22);
  for (let i = 0; i < 3; i++) {
    const w = h * (0.52 - i * 0.13);
    const topY = baseY - h * (0.34 + i * 0.3);
    const grad = ctx.createLinearGradient(cx - w / 2, topY, cx + w / 2, topY + h * 0.4);
    grad.addColorStop(0, shade(tone, 26));
    grad.addColorStop(0.55, tone);
    grad.addColorStop(1, shade(tone, -34));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, topY - h * 0.24);
    ctx.lineTo(cx + w / 2, topY + h * 0.18);
    ctx.lineTo(cx - w / 2, topY + h * 0.18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,220,150,0.35)';
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h * 1.06);
  ctx.lineTo(cx + 3, baseY - h * 0.8);
  ctx.lineTo(cx, baseY - h * 0.82);
  ctx.closePath();
  ctx.fill();
}

export function drawBannerFlag(ctx, cx, baseY, h, time, main = '#b33a3a', accent = '#f3d27a') {
  ctx.strokeStyle = '#3a2a18';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.lineTo(cx, baseY - h); ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath(); ctx.arc(cx, baseY - h - 3, 4, 0, Math.PI * 2); ctx.fill();
  const wave = Math.sin(time * 3.2 + cx * 0.05) * 3;
  const grad = ctx.createLinearGradient(cx, baseY - h, cx + h * 0.62, baseY - h);
  grad.addColorStop(0, shade(main, 24));
  grad.addColorStop(1, shade(main, -30));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h + 2);
  ctx.quadraticCurveTo(cx + h * 0.34, baseY - h - 4 + wave, cx + h * 0.64, baseY - h + 7 + wave);
  ctx.quadraticCurveTo(cx + h * 0.34, baseY - h + 16 + wave, cx, baseY - h + 24);
  ctx.closePath();
  ctx.fill();
  // Star sigil.
  ctx.fillStyle = accent;
  const sx = cx + h * 0.26, sy = baseY - h + 12 + wave * 0.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 6.4 : 2.7;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const px = sx + Math.cos(a) * r, py = sy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export function drawTerrainTile(ctx, ch, px, py, size, x, y, time) {
  const checker = (x + y) % 2 === 0;
  let top, bottom;
  switch (ch) {
    case 'R': top = '#2e6ea8'; bottom = '#17456e'; break;
    case 'B': top = '#8a6a42'; bottom = '#5e4426'; break;
    case '=': top = checker ? '#b39a68' : '#a78d5c'; bottom = '#7d653c'; break;
    case 'T': top = checker ? '#8d929e' : '#7e8492'; bottom = '#565c68'; break;
    case 'H': top = checker ? '#7d9a52' : '#71904a'; bottom = '#4c6630'; break;
    case 'F': top = checker ? '#3f7040' : '#38653a'; bottom = '#234a28'; break;
    case '*': top = '#a8a06a'; bottom = '#6e6a3e'; break;
    default: top = checker ? '#6fa653' : '#649a4b'; bottom = '#446e33';
  }
  const grad = ctx.createLinearGradient(px, py, px, py + size);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, size, size);
  // Soft top-light so the board reads as lit ground, not flat colour.
  const light = ctx.createRadialGradient(
    px + size * 0.5, py + size * 0.28, 4, px + size * 0.5, py + size * 0.5, size * 0.85);
  light.addColorStop(0, 'rgba(255,236,190,0.16)');
  light.addColorStop(1, 'rgba(10,16,8,0.14)');
  ctx.fillStyle = light;
  ctx.fillRect(px, py, size, size);

  if (ch === '.' || ch === 'F' || ch === 'H') {
    speckle(ctx, px, py, size, x, y, 16, '#2e5226', 0.5);
    speckle(ctx, px, py, size, x + 40, y, 8, '#cfe8a8', 0.4);
    // Grass tufts.
    ctx.strokeStyle = 'rgba(40,84,34,0.8)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      const gx = px + 6 + hash2(x * 7 + i, y * 11) * (size - 12);
      const gy = py + size - 5 - hash2(x * 3 + i, y * 5) * (size * 0.4);
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 2.5, gy - 6);
      ctx.moveTo(gx + 2, gy); ctx.lineTo(gx + 3.5, gy - 7);
      ctx.stroke();
    }
    if (hash2(x * 3, y * 7) > 0.72 && ch === '.') {
      ctx.fillStyle = '#f6d8e8';
      const fx = px + 12 + hash2(x, y * 3) * (size - 24);
      const fy = py + 12 + hash2(x * 5, y) * (size - 24);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f2b84b';
      ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (ch === 'F') {
    pineTree(ctx, px + size * 0.3, py + size * 0.82, size * 0.78, '#2c5c34');
    pineTree(ctx, px + size * 0.68, py + size * 0.92, size * 0.95, '#35703e');
    pineTree(ctx, px + size * 0.52, py + size * 0.6, size * 0.55, '#2a5530');
  }
  if (ch === 'H') {
    // Mound shading + craggy rocks.
    const mound = ctx.createRadialGradient(
      px + size * 0.5, py + size * 0.42, 4, px + size * 0.5, py + size * 0.55, size * 0.62);
    mound.addColorStop(0, 'rgba(255,240,200,0.30)');
    mound.addColorStop(0.7, 'rgba(60,80,40,0.05)');
    mound.addColorStop(1, 'rgba(30,44,22,0.4)');
    ctx.fillStyle = mound;
    ctx.beginPath();
    ctx.ellipse(px + size / 2, py + size * 0.56, size * 0.47, size * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a8f96';
    for (const [rx, ry, rw] of [[0.3, 0.62, 13], [0.62, 0.5, 17], [0.5, 0.74, 10]]) {
      const cxr = px + size * rx, cyr = py + size * ry;
      const rockGrad = ctx.createLinearGradient(cxr, cyr - rw, cxr, cyr + rw * 0.6);
      rockGrad.addColorStop(0, '#b9bec7');
      rockGrad.addColorStop(1, '#5f646e');
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.moveTo(cxr - rw, cyr + rw * 0.5);
      ctx.lineTo(cxr - rw * 0.4, cyr - rw * 0.7);
      ctx.lineTo(cxr + rw * 0.5, cyr - rw * 0.45);
      ctx.lineTo(cxr + rw, cyr + rw * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (ch === 'R') {
    speckle(ctx, px, py, size, x, y, 10, '#bfe4ff', 0.35);
    ctx.strokeStyle = 'rgba(190,228,255,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + size * (0.24 + i * 0.27);
      const off = Math.sin(time * 2.2 + x * 1.3 + i * 2) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 6 + off, wy);
      ctx.quadraticCurveTo(px + size * 0.5, wy - 5, px + size - 6 + off, wy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 4; i++) {
      const sx = px + hash2(x * 9 + i, y * 4) * size;
      const sy = py + hash2(x * 4, y * 9 + i) * size;
      ctx.fillRect(sx, sy, 5, 1.8);
    }
  }
  if (ch === 'B') {
    ctx.fillStyle = '#2e6ea8';
    ctx.fillRect(px, py, 7, size);
    ctx.fillRect(px + size - 7, py, 7, size);
    for (let i = 0; i < 5; i++) {
      const plankY = py + 3 + i * (size - 6) / 5;
      const pg = ctx.createLinearGradient(px, plankY, px, plankY + (size - 6) / 5);
      pg.addColorStop(0, i % 2 ? '#9a7a4e' : '#a9885a');
      pg.addColorStop(1, '#63482a');
      ctx.fillStyle = pg;
      ctx.fillRect(px + 5, plankY, size - 10, (size - 6) / 5 - 2);
    }
    ctx.strokeStyle = '#4a3418';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 2); ctx.lineTo(px + 8, py + size - 2);
    ctx.moveTo(px + size - 8, py + 2); ctx.lineTo(px + size - 8, py + size - 2);
    ctx.stroke();
  }
  if (ch === '=') {
    speckle(ctx, px, py, size, x, y, 18, '#6e5732', 0.5);
    speckle(ctx, px, py, size, x + 9, y, 8, '#e8d8ae', 0.45);
    ctx.strokeStyle = 'rgba(110,87,50,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, py + size * 0.32); ctx.lineTo(px + size, py + size * 0.32);
    ctx.moveTo(px, py + size * 0.68); ctx.lineTo(px + size, py + size * 0.68);
    ctx.stroke();
  }
  if (ch === 'T') {
    // Stone slabs, crenellated back wall, corner tower hint.
    ctx.strokeStyle = 'rgba(40,44,54,0.5)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + size * i / 3, py); ctx.lineTo(px + size * i / 3, py + size);
      ctx.moveTo(px, py + size * i / 3); ctx.lineTo(px + size, py + size * i / 3);
      ctx.stroke();
    }
    speckle(ctx, px, py, size, x, y, 12, '#3c414c', 0.4);
    const wallGrad = ctx.createLinearGradient(px, py, px, py + 20);
    wallGrad.addColorStop(0, '#aab0bc');
    wallGrad.addColorStop(1, '#666c78');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(px + 3, py + 8, size - 6, 13);
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 5 + i * (size - 10) / 4, py + 2, 9, 8);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(px + size / 2 - 2.5, py + 12, 5, 6);
  }
  if (ch === '*') {
    speckle(ctx, px, py, size, x, y, 12, '#7d7748', 0.5);
    ctx.strokeStyle = 'rgba(243,210,122,0.85)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.ellipse(px + size / 2, py + size * 0.72, size * 0.36, size * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    drawBannerFlag(ctx, px + size * 0.5, py + size * 0.86, size * 0.95, time);
  }
  // Grid edge, subtle so terrain stays the star.
  ctx.strokeStyle = 'rgba(16,22,14,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
}

// --- Unit figures ----------------------------------------------------------
// Local space: origin at ground center, figure ~100 tall, facing +x when
// flipped. scale multiplies to pixels (0.78 ≈ 78px tall on the board).

function cloakBody(ctx, c, w, h, tattered) {
  const grad = ctx.createLinearGradient(-w / 2, -h, w / 2, 0);
  grad.addColorStop(0, shade(c.main, 34));
  grad.addColorStop(0.5, c.main);
  grad.addColorStop(1, shade(c.main, -46));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.30, -h);
  ctx.quadraticCurveTo(-w * 0.56, -h * 0.45, -w * 0.5, 0);
  if (tattered) {
    for (let i = 0; i < 5; i++) {
      const tx = -w * 0.5 + (i + 0.5) * w / 5;
      ctx.lineTo(tx, -h * (0.05 + (i % 2) * 0.07));
      ctx.lineTo(-w * 0.5 + (i + 1) * w / 5, 0);
    }
  } else {
    ctx.quadraticCurveTo(0, h * 0.045, w * 0.5, 0);
  }
  ctx.quadraticCurveTo(w * 0.56, -h * 0.45, w * 0.30, -h);
  ctx.quadraticCurveTo(0, -h * 1.09, -w * 0.30, -h);
  ctx.closePath();
  ctx.fill();
  // Chest panel + belt.
  ctx.fillStyle = c.cloth;
  ctx.beginPath();
  ctx.moveTo(-w * 0.17, -h * 0.97);
  ctx.lineTo(w * 0.17, -h * 0.97);
  ctx.lineTo(w * 0.10, -h * 0.55);
  ctx.lineTo(-w * 0.10, -h * 0.55);
  ctx.closePath();
  ctx.globalAlpha = 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = shade(c.dark, -8);
  ctx.fillRect(-w * 0.34, -h * 0.52, w * 0.68, h * 0.085);
  ctx.fillStyle = c.accent;
  ctx.fillRect(-4, -h * 0.52, 8, h * 0.085);
  // Rim light on the lit edge.
  ctx.strokeStyle = 'rgba(255,232,190,0.75)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-w * 0.30, -h * 0.98);
  ctx.quadraticCurveTo(-w * 0.54, -h * 0.45, -w * 0.48, -h * 0.04);
  ctx.stroke();
}

function head(ctx, skin, r = 12.5) {
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 2, 0, 0, r * 1.25);
  grad.addColorStop(0, shade(skin, 30));
  grad.addColorStop(1, shade(skin, -28));
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
}

function eyes(ctx, glow) {
  ctx.fillStyle = glow || '#2a1e16';
  ctx.beginPath(); ctx.arc(-4.4, -0.5, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4.4, -0.5, 1.7, 0, Math.PI * 2); ctx.fill();
  if (glow) {
    ctx.fillStyle = 'rgba(255,160,60,0.35)';
    ctx.beginPath(); ctx.arc(-4.4, -0.5, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.4, -0.5, 4, 0, Math.PI * 2); ctx.fill();
  }
}

function blade(ctx, x, y, len, angle, tint = '#dfe6ee') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createLinearGradient(0, -3, 0, 3);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.5, tint);
  grad.addColorStop(1, '#8b96a5');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -3); ctx.lineTo(len, 0); ctx.lineTo(0, 3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(-9, -2.2, 9, 4.4);
  ctx.fillStyle = '#c9a24b';
  ctx.fillRect(-1.5, -6, 3, 12);
  ctx.restore();
}

export function drawUnitFigure(ctx, unit, cx, baseY, scale, time, opts = {}) {
  const c = unit.colors;
  const hero = unit.side === 'hero';
  const bob = opts.still ? 0 : Math.sin(time * 2.4 + unit.id * 1.37) * 1.6;
  ctx.save();
  ctx.translate(cx, baseY);
  // Ground shadow.
  ctx.fillStyle = 'rgba(10,14,10,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 30 * scale, 8.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, bob * scale);
  ctx.scale(scale * (opts.flip ? -1 : 1), scale);
  if (opts.grey) ctx.globalAlpha = 0.55;
  const skin = hero ? '#eec39a' : unit.cls === 'wraith' ? '#dff4fb' : '#b8b0a0';
  const big = unit.isBoss || unit.cls === 'brute';
  const w = big ? 74 : 56;
  const h = big ? 66 : 58;

  if (unit.cls === 'wraith') ctx.globalAlpha *= 0.88;

  switch (unit.cls) {
    case 'knight': {
      // Tower shield first (behind banner pole), then body, helm, sword.
      cloakBody(ctx, c, w, h, false);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx);
      ctx.fillStyle = '#c7ccd6';
      ctx.beginPath(); ctx.arc(0, -3, 13.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.moveTo(-2, -16); ctx.quadraticCurveTo(10, -30, 20, -24);
      ctx.quadraticCurveTo(9, -18, 3, -13); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Banner pole on her back.
      ctx.strokeStyle = '#4a3418'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(-19, 2); ctx.lineTo(-19, -118); ctx.stroke();
      drawBannerFlag(ctx, -19, -26, 92, time, '#b33a3a', '#f3d27a');
      // Tower shield.
      const sg = ctx.createLinearGradient(-34, -62, -6, -6);
      sg.addColorStop(0, '#e8ecf2'); sg.addColorStop(0.5, '#aeb6c4'); sg.addColorStop(1, '#6e7686');
      ctx.fillStyle = sg;
      roundRectPath(ctx, -36, -64, 27, 56, 7); ctx.fill();
      ctx.strokeStyle = '#c9a24b'; ctx.lineWidth = 3;
      roundRectPath(ctx, -36, -64, 27, 56, 7); ctx.stroke();
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.moveTo(-22.5, -56); ctx.lineTo(-14, -36); ctx.lineTo(-22.5, -16); ctx.lineTo(-31, -36);
      ctx.closePath(); ctx.fill();
      blade(ctx, 22, -44, 40, -0.5);
      break;
    }
    case 'ranger': {
      cloakBody(ctx, c, w, h, false);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx);
      // Hood.
      ctx.fillStyle = shade(c.main, -14);
      ctx.beginPath();
      ctx.arc(0, -2, 15.5, Math.PI * 0.95, Math.PI * 2.05);
      ctx.quadraticCurveTo(16, 8, 9, 10);
      ctx.quadraticCurveTo(0, 3, -9, 10);
      ctx.quadraticCurveTo(-16, 8, -15, -2);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      // Quiver.
      ctx.save(); ctx.translate(-20, -52); ctx.rotate(0.5);
      ctx.fillStyle = '#6e4a26'; ctx.fillRect(-5, -16, 10, 34);
      ctx.strokeStyle = '#d9c27a'; ctx.lineWidth = 2;
      for (const dx of [-3, 0, 3]) {
        ctx.beginPath(); ctx.moveTo(dx, -16); ctx.lineTo(dx, -26); ctx.stroke();
        ctx.fillStyle = '#e8e2cc';
        ctx.beginPath(); ctx.moveTo(dx, -30); ctx.lineTo(dx + 3, -24); ctx.lineTo(dx - 3, -24);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // Longbow, drawn curve with string and nocked arrow.
      ctx.strokeStyle = '#7a5228'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(24, -92);
      ctx.quadraticCurveTo(46, -48, 24, -4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,236,220,0.9)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(24, -92); ctx.lineTo(30, -48); ctx.lineTo(24, -4); ctx.stroke();
      ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(14, -48); ctx.lineTo(52, -48); ctx.stroke();
      ctx.fillStyle = '#e8ecf2';
      ctx.beginPath(); ctx.moveTo(60, -48); ctx.lineTo(50, -52); ctx.lineTo(50, -44);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'mage': {
      cloakBody(ctx, c, w, h, false);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx);
      ctx.fillStyle = '#cfd4de'; // beard
      ctx.beginPath();
      ctx.moveTo(-9, 4); ctx.quadraticCurveTo(0, 26, 9, 4);
      ctx.quadraticCurveTo(0, 10, -9, 4); ctx.closePath(); ctx.fill();
      // Tall storm hat with bent tip.
      const hg = ctx.createLinearGradient(-16, 0, 16, -46);
      hg.addColorStop(0, shade(c.main, 22)); hg.addColorStop(1, c.dark);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(-15, -6);
      ctx.quadraticCurveTo(-6, -34, 12, -52);
      ctx.quadraticCurveTo(16, -38, 12, -26);
      ctx.quadraticCurveTo(14, -14, 15, -6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = c.dark;
      ctx.beginPath(); ctx.ellipse(0, -5, 20, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.fillRect(-13, -12, 26, 4.5);
      ctx.restore();
      // Staff with crackling orb.
      ctx.strokeStyle = '#4a3418'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(30, -88); ctx.stroke();
      const pulse = 0.75 + 0.25 * Math.sin(time * 5 + unit.id);
      const orb = ctx.createRadialGradient(30, -94, 1, 30, -94, 17 * pulse);
      orb.addColorStop(0, 'rgba(220,250,255,0.98)');
      orb.addColorStop(0.45, 'rgba(127,227,255,0.85)');
      orb.addColorStop(1, 'rgba(90,120,255,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.arc(30, -94, 17 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(190,240,255,0.9)'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(30, -94); ctx.lineTo(38, -84); ctx.lineTo(33, -80); ctx.lineTo(42, -70);
      ctx.stroke();
      break;
    }
    case 'cleric': {
      cloakBody(ctx, c, w, h, false);
      // Halo.
      ctx.strokeStyle = 'rgba(255,205,110,0.95)'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.ellipse(0, -h - 30, 15, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,205,110,0.35)'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.ellipse(0, -h - 30, 15, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx);
      ctx.fillStyle = '#e8dcc0'; // veil
      ctx.beginPath();
      ctx.arc(0, -3, 15, Math.PI * 0.9, Math.PI * 2.1);
      ctx.quadraticCurveTo(17, 14, 12, 22);
      ctx.lineTo(6, 6); ctx.lineTo(-6, 6); ctx.lineTo(-12, 22);
      ctx.quadraticCurveTo(-17, 14, -15, -3);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      // Sun staff.
      ctx.strokeStyle = '#8a6a34'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(26, -80); ctx.stroke();
      const sun = ctx.createRadialGradient(26, -90, 1, 26, -90, 20);
      sun.addColorStop(0, 'rgba(255,246,210,1)');
      sun.addColorStop(0.5, 'rgba(255,179,71,0.9)');
      sun.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = sun;
      ctx.beginPath(); ctx.arc(26, -90, 20, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + time * 0.4;
        ctx.beginPath();
        ctx.moveTo(26 + Math.cos(a) * 10, -90 + Math.sin(a) * 10);
        ctx.lineTo(26 + Math.cos(a) * 16, -90 + Math.sin(a) * 16);
        ctx.stroke();
      }
      break;
    }
    case 'rogue': {
      cloakBody(ctx, c, w * 0.92, h, false);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin);
      ctx.fillStyle = shade(c.main, -20); // deep hood
      ctx.beginPath();
      ctx.arc(0, -2, 16, Math.PI * 0.9, Math.PI * 2.1);
      ctx.quadraticCurveTo(17, 10, 10, 13);
      ctx.quadraticCurveTo(0, 5, -10, 13);
      ctx.quadraticCurveTo(-17, 10, -16, -2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#14181f'; // mask
      ctx.fillRect(-10, 1, 20, 9);
      ctx.fillStyle = '#c8f7a8';
      ctx.beginPath(); ctx.arc(-4.4, -2, 1.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.4, -2, 1.9, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // Twin daggers, one venom-green.
      blade(ctx, 24, -40, 30, -0.35, '#cfe8c8');
      ctx.fillStyle = 'rgba(159,232,112,0.85)';
      ctx.beginPath(); ctx.arc(48, -50, 3.4, 0, Math.PI * 2); ctx.fill();
      blade(ctx, -22, -36, 26, 2.75);
      break;
    }
    case 'engineer': {
      // Mortar tube on the back.
      ctx.save(); ctx.translate(-16, -64); ctx.rotate(-0.62);
      const tube = ctx.createLinearGradient(-8, 0, 8, 0);
      tube.addColorStop(0, '#9aa2ae'); tube.addColorStop(0.5, '#5c646f'); tube.addColorStop(1, '#333a44');
      ctx.fillStyle = tube;
      ctx.fillRect(-8, -42, 16, 48);
      ctx.fillStyle = '#22282f';
      ctx.beginPath(); ctx.ellipse(0, -42, 8, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.fillRect(-8, -14, 16, 5);
      ctx.restore();
      cloakBody(ctx, c, w, h, false);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx);
      ctx.fillStyle = '#5a3a22'; // cap + beard
      ctx.beginPath(); ctx.arc(0, -5, 13.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-15, -7, 30, 4);
      ctx.fillStyle = '#7a4a2a';
      ctx.beginPath();
      ctx.moveTo(-9, 3); ctx.quadraticCurveTo(0, 20, 9, 3);
      ctx.quadraticCurveTo(0, 8, -9, 3); ctx.closePath(); ctx.fill();
      // Goggles pushed up.
      ctx.strokeStyle = '#333a44'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(-5.5, -11, 4.6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(5.5, -11, 4.6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(127,227,255,0.55)';
      ctx.beginPath(); ctx.arc(-5.5, -11, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(5.5, -11, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // Wrench + shell in hand.
      ctx.save(); ctx.translate(24, -38); ctx.rotate(-0.7);
      ctx.fillStyle = '#aab2be'; ctx.fillRect(-2.5, -20, 5, 26);
      ctx.beginPath(); ctx.arc(0, -24, 7, 0.6, Math.PI * 1.7); ctx.lineTo(0, -24); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#3c434e';
      ctx.beginPath(); ctx.ellipse(14, -16, 6, 9, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.fillRect(9, -22, 9, 3.4);
      break;
    }
    case 'husk': {
      cloakBody(ctx, c, w, h, true);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx, '#ff9a3c');
      ctx.strokeStyle = 'rgba(60,48,36,0.8)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(5, 8); ctx.stroke();
      ctx.restore();
      blade(ctx, 22, -42, 34, -0.9, '#b8a888');
      break;
    }
    case 'spearman': {
      cloakBody(ctx, c, w, h, true);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx, '#a8c8e8');
      ctx.fillStyle = '#7d8794';
      ctx.beginPath(); ctx.arc(0, -3, 13.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-13.5, -5, 27, 4);
      ctx.restore();
      // Long pike.
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(16, 2); ctx.lineTo(34, -104); ctx.stroke();
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath();
      ctx.moveTo(34, -122); ctx.lineTo(40, -102); ctx.lineTo(29, -104);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d6b7a';
      ctx.beginPath(); ctx.arc(-24, -36, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#39434f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(-24, -36, 15, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'archer': {
      cloakBody(ctx, c, w, h, true);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx, '#c8e88a');
      ctx.fillStyle = shade(c.main, -18);
      ctx.beginPath();
      ctx.arc(0, -2, 15.5, Math.PI * 0.95, Math.PI * 2.05);
      ctx.quadraticCurveTo(16, 8, 9, 10);
      ctx.quadraticCurveTo(0, 3, -9, 10);
      ctx.quadraticCurveTo(-16, 8, -15, -2);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-24, -88);
      ctx.quadraticCurveTo(-46, -46, -24, -4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(220,226,200,0.85)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-24, -88); ctx.lineTo(-30, -46); ctx.lineTo(-24, -4); ctx.stroke();
      break;
    }
    case 'cultist': {
      cloakBody(ctx, c, w, h, true);
      ctx.save(); ctx.translate(0, -h - 11); head(ctx, skin); eyes(ctx, '#ff5fa2');
      ctx.fillStyle = shade(c.main, -16);
      ctx.beginPath();
      ctx.moveTo(-15, 8);
      ctx.quadraticCurveTo(-17, -22, 0, -30);
      ctx.quadraticCurveTo(17, -22, 15, 8);
      ctx.quadraticCurveTo(0, 0, -15, 8);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#2c1238'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(28, -82); ctx.stroke();
      const pulse = 0.8 + 0.2 * Math.sin(time * 4.2 + unit.id);
      const orb = ctx.createRadialGradient(28, -90, 1, 28, -90, 16 * pulse);
      orb.addColorStop(0, 'rgba(255,220,240,1)');
      orb.addColorStop(0.5, 'rgba(255,95,162,0.9)');
      orb.addColorStop(1, 'rgba(120,30,140,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.arc(28, -90, 16 * pulse, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'brute': {
      cloakBody(ctx, c, w, h, true);
      // Shoulder pauldrons with ember cracks.
      for (const sx of [-30, 30]) {
        const pg = ctx.createRadialGradient(sx - 6, -h - 6, 3, sx, -h, 24);
        pg.addColorStop(0, '#a85a44'); pg.addColorStop(1, '#4a1e16');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(sx, -h + 2, 20, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(255,176,58,0.9)'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 10, -h - 8); ctx.lineTo(sx - 2, -h + 2); ctx.lineTo(sx + 6, -h - 6);
        ctx.stroke();
      }
      ctx.save(); ctx.translate(0, -h - 10); head(ctx, '#c09878', 14); eyes(ctx, '#ffb03a');
      ctx.fillStyle = '#3a2418';
      ctx.beginPath(); ctx.arc(0, -6, 14.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#e8dcc8'; // tusks
      ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(-6, -2); ctx.lineTo(-3, 8); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(6, -2); ctx.lineTo(3, 8); ctx.closePath(); ctx.fill();
      ctx.restore();
      // Massive cleaver.
      ctx.save(); ctx.translate(34, -46); ctx.rotate(-0.55);
      const cg = ctx.createLinearGradient(0, -16, 0, 16);
      cg.addColorStop(0, '#e8ecf2'); cg.addColorStop(1, '#7d8592');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(0, -14); ctx.lineTo(46, -10); ctx.lineTo(50, 12); ctx.lineTo(0, 14);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4a3418'; ctx.fillRect(-14, -3, 14, 6);
      ctx.restore();
      break;
    }
    case 'wraith': {
      // Translucent shroud, no legs, trailing mist.
      const grad = ctx.createLinearGradient(0, -h - 24, 0, 6);
      grad.addColorStop(0, 'rgba(220,246,255,0.95)');
      grad.addColorStop(0.55, 'rgba(159,216,232,0.75)');
      grad.addColorStop(1, 'rgba(120,180,210,0.12)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-20, -h);
      ctx.quadraticCurveTo(-30, -h * 0.4, -24, 2);
      for (let i = 0; i < 4; i++) {
        const tx = -24 + (i + 0.5) * 12;
        ctx.quadraticCurveTo(tx, -12 - (i % 2) * 8, -24 + (i + 1) * 12, 2);
      }
      ctx.quadraticCurveTo(30, -h * 0.4, 20, -h);
      ctx.quadraticCurveTo(0, -h - 12, -20, -h);
      ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(0, -h - 12);
      ctx.fillStyle = 'rgba(16,34,48,0.92)';
      ctx.beginPath(); ctx.ellipse(0, 0, 13, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bdf3ff';
      ctx.beginPath(); ctx.arc(-4.6, -2, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.6, -2, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      blade(ctx, 24, -42, 32, -0.4, '#cfeef7');
      break;
    }
    case 'boss': {
      // Great hollow banner behind, horned helm, star-cracked armor.
      ctx.strokeStyle = '#1a1424'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-26, 2); ctx.lineTo(-26, -142); ctx.stroke();
      const wave = Math.sin(time * 2.6) * 4;
      const bg = ctx.createLinearGradient(-26, -142, 34, -142);
      bg.addColorStop(0, '#3a2a52'); bg.addColorStop(1, '#171021');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-26, -140);
      ctx.quadraticCurveTo(8, -148 + wave, 40, -132 + wave);
      ctx.quadraticCurveTo(10, -118 + wave, -26, -104);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,207,92,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-26, -140);
      ctx.quadraticCurveTo(8, -148 + wave, 40, -132 + wave);
      ctx.stroke();
      // Hollow star: ring with a void center.
      ctx.strokeStyle = '#ffcf5c'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(4, -124 + wave * 0.6, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#0a0614';
      ctx.beginPath(); ctx.arc(4, -124 + wave * 0.6, 6.4, 0, Math.PI * 2); ctx.fill();
      cloakBody(ctx, c, w, h, true);
      // Star cracks glowing through the armor.
      ctx.strokeStyle = 'rgba(255,207,92,0.95)'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-8, -h * 0.9); ctx.lineTo(2, -h * 0.66); ctx.lineTo(-4, -h * 0.44);
      ctx.moveTo(2, -h * 0.66); ctx.lineTo(14, -h * 0.58);
      ctx.stroke();
      for (const sx of [-32, 32]) {
        const pg = ctx.createRadialGradient(sx - 6, -h - 8, 3, sx, -h, 26);
        pg.addColorStop(0, '#5a4a78'); pg.addColorStop(1, '#1c1429');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(sx, -h + 2, 21, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = '#ffcf5c'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(sx, -h + 2, 21, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      }
      ctx.save(); ctx.translate(0, -h - 12); head(ctx, '#cbb8d8', 13.5); eyes(ctx, '#ffcf5c');
      // Horned helm.
      ctx.fillStyle = '#241a33';
      ctx.beginPath(); ctx.arc(0, -4, 15, Math.PI, 0); ctx.fill();
      ctx.fillRect(-15, -6, 30, 5);
      for (const s of [-1, 1]) {
        ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(s * 13, -10);
        ctx.quadraticCurveTo(s * 30, -22, s * 32, -40);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath(); ctx.arc(0, -13, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      blade(ctx, 36, -48, 52, -0.45, '#e8d8ff');
      break;
    }
    default:
      cloakBody(ctx, c, w, h, !hero);
  }

  // Hit flash.
  if (unit.flash > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255,240,220,${(unit.flash * 0.55).toFixed(3)})`;
    ctx.fillRect(-52, -150, 104, 152);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

// Circular portrait for the initiative queue and roster cards: the same
// figure, cropped to a bust, so faces match the battlefield.
export function drawPortrait(ctx, unit, cx, cy, r, time) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const bg = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  bg.addColorStop(0, shade(unit.colors.main, 30));
  bg.addColorStop(1, unit.colors.dark);
  ctx.fillStyle = bg;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = (r * 2.5) / 100;
  drawUnitFigure(ctx, unit, cx, cy + r * 1.62, scale, time, { still: true, flip: unit.side === 'enemy' });
  ctx.restore();
  ctx.strokeStyle = unit.side === 'hero' ? '#f3d27a' : '#ff7a6b';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}
