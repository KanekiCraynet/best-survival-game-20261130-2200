// Emberfall Vale — all drawing, canvas 2D, no assets: every sprite is
// painted from the same shapes the simulation uses, so a screenshot can
// never show something the game does not have.
//
// Performance notes: the grass/lake base is pre-rendered once per light
// band to offscreen canvases, fire glows are pre-rendered sprites drawn
// with drawImage (no per-frame gradients, no 'lighter' compositing), and
// the build toolbar is only rebuilt when the inventory changes.
import { BUILD, DAY, FIELD, FUEL, LAKE, PALETTE, STATS, WOLF } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const BUILD_ORDER = ['campfire', 'shelter', 'trap', 'beacon'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Text with a dark outline so it stays legible on any ground or bar fill. */
function outlinedText(ctx, text, x, y) {
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, fill, label, value) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fill;
  if (frac > 0) {
    roundRect(ctx, x + 2, y + 2, Math.max(4, (w - 4) * frac), h - 4, 4);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  outlinedText(ctx, `${label} ${value}`, x + 8, y + h / 2 + 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const scale = { x: 1, y: 1, ox: 0, oy: 0 };

  // Pre-rendered scenery: the grass/lake base (one per light band) and the
  // starfield. Decorations and nodes stay live — they change on reset.
  let baseDay = null;
  let baseNight = null;
  let stars = null;
  let glowWarm = null;
  let glowLantern = null;

  function makeGlow(color) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(128, 128, 4, 128, 128, 128);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255, 154, 60, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    return c;
  }

  function makeBase(night) {
    const c = document.createElement('canvas');
    c.width = FIELD.width;
    c.height = FIELD.height;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, night ? '#3d5c33' : '#6d9a52');
    grad.addColorStop(1, night ? '#2c4426' : '#557d40');
    g.fillStyle = grad;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mown patches so the grass is not a flat sheet.
    g.fillStyle = night ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 14; i++) {
      const x = (i * 173) % FIELD.width;
      const y = 90 + ((i * 97) % 580);
      g.beginPath();
      g.ellipse(x, y, 120, 46, 0.3, 0, Math.PI * 2);
      g.fill();
    }
    // The lake, bottom right.
    const wg = g.createRadialGradient(LAKE.x, LAKE.y, 10, LAKE.x, LAKE.y, 190);
    wg.addColorStop(0, night ? '#274b63' : '#6fb3cc');
    wg.addColorStop(1, night ? '#16283a' : '#4f8fa8');
    g.fillStyle = wg;
    g.beginPath();
    g.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(LAKE.x, LAKE.y - 12, 120, 52, 0, Math.PI * 1.1, Math.PI * 1.7);
    g.stroke();
    return c;
  }

  function makeStars() {
    const c = document.createElement('canvas');
    c.width = FIELD.width;
    c.height = 240;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 331) % FIELD.width;
      const y = 30 + ((i * 173) % 180);
      g.fillRect(x, y, 2, 2);
    }
    return c;
  }

  let lastW = 0;
  let lastH = 0;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w === lastW && h === lastH) return;
    lastW = w;
    lastH = h;
    // DPR 1.5 is plenty for a 1280x720 logical field; 2x doubles the
    // backing store for no visible gain here.
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const s = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    scale.x = s;
    scale.y = s;
    scale.ox = (canvas.width - FIELD.width * s) / 2;
    scale.oy = (canvas.height - FIELD.height * s) / 2;
  }
  resize();
  let resizeQueued = false;
  window.addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; resize(); });
  });

  function drawGround(state, light) {
    if (!baseDay) baseDay = makeBase(false);
    if (!baseNight) baseNight = makeBase(true);
    const night = light <= 0.7;
    ctx.drawImage(night ? baseNight : baseDay, 0, 0);
    // Crossfade at dawn/dusk: the day base under a translucent night base.
    if (light > 0.7 && light < 1) {
      ctx.globalAlpha = 1 - light;
      ctx.drawImage(baseNight, 0, 0);
      ctx.globalAlpha = 1;
    }
    // Decorations.
    for (const d of state.decorations) {
      if (d.kind === 'flower') {
        ctx.fillStyle = d.hue;
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(d.x + Math.cos(a) * 3.5, d.y + Math.sin(a) * 3.5, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#f2d06b';
        ctx.beginPath();
        ctx.arc(d.x, d.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'pebble') {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, 5, 3.5, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#d8c9a3';
        ctx.beginPath();
        ctx.arc(d.x, d.y - 2, 4, 0, Math.PI);
        ctx.fill();
        ctx.fillRect(d.x - 4, d.y - 2, 8, 3);
      }
    }
  }

  function drawNode(n, time) {
    const sway = Math.sin(time * 1.2 + n.sway) * 2;
    if (n.kind === 'tree') {
      ctx.fillStyle = PALETTE.treeTrunk;
      ctx.fillRect(n.x - 5, n.y - 8, 10, 26);
      ctx.fillStyle = PALETTE.treeLeaf;
      ctx.beginPath();
      ctx.arc(n.x + sway, n.y - 34, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.treeLeaf2;
      ctx.beginPath();
      ctx.arc(n.x + sway - 12, n.y - 20, 17, 0, Math.PI * 2);
      ctx.arc(n.x + sway + 13, n.y - 22, 15, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.kind === 'rock') {
      ctx.fillStyle = PALETTE.rockDark;
      ctx.beginPath();
      ctx.moveTo(n.x - 24, n.y + 10);
      ctx.lineTo(n.x - 14, n.y - 18);
      ctx.lineTo(n.x + 8, n.y - 22);
      ctx.lineTo(n.x + 24, n.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.rock;
      ctx.beginPath();
      ctx.moveTo(n.x - 18, n.y + 8);
      ctx.lineTo(n.x - 10, n.y - 14);
      ctx.lineTo(n.x + 8, n.y - 16);
      ctx.lineTo(n.x + 18, n.y + 6);
      ctx.closePath();
      ctx.fill();
    } else if (n.kind === 'bush') {
      ctx.fillStyle = '#2f6b33';
      ctx.beginPath();
      ctx.arc(n.x - 10, n.y - 4, 12, 0, Math.PI * 2);
      ctx.arc(n.x + 10, n.y - 4, 12, 0, Math.PI * 2);
      ctx.arc(n.x, n.y - 12, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.berry;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.6;
        ctx.beginPath();
        ctx.arc(n.x + Math.cos(a) * 10, n.y - 6 + Math.sin(a) * 7, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Grass tuft: fibre.
      ctx.strokeStyle = '#8fae62';
      ctx.lineWidth = 2.5;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(n.x + i * 5, n.y + 6);
        ctx.quadraticCurveTo(n.x + i * 6, n.y - 8, n.x + i * 9, n.y - 14);
        ctx.stroke();
      }
    }
    // Damage ticks.
    if (n.hp < n.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      roundRect(ctx, n.x - 18, n.y - 52, 36, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      roundRect(ctx, n.x - 17, n.y - 51, 34 * (n.hp / n.maxHp), 4, 2);
      ctx.fill();
    }
  }

  function drawStructure(s, time) {
    if (s.kind === 'campfire' || s.kind === 'beacon') {
      const big = s.kind === 'beacon';
      const r = big ? 34 : 22;
      ctx.fillStyle = PALETTE.rockDark;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r * 0.45, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#5a3d24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x - 12, s.y + 2);
      ctx.lineTo(s.x + 12, s.y - 4);
      ctx.moveTo(s.x + 12, s.y + 2);
      ctx.lineTo(s.x - 12, s.y - 4);
      ctx.stroke();
      if (s.lit) {
        if (!glowWarm) glowWarm = makeGlow('rgba(255, 170, 60, 0.55)');
        const gs = big ? 190 : 120;
        ctx.drawImage(glowWarm, s.x - gs / 2, s.y - 14 - gs / 2, gs, gs);
        const flick = Math.sin(time * 11 + s.x) * 0.25 + Math.sin(time * 23) * 0.15;
        const fh = (big ? 52 : 30) * (1 + flick * 0.3);
        ctx.fillStyle = PALETTE.fire;
        ctx.beginPath();
        ctx.moveTo(s.x - 11, s.y);
        ctx.quadraticCurveTo(s.x - 13, s.y - fh * 0.7, s.x, s.y - fh);
        ctx.quadraticCurveTo(s.x + 13, s.y - fh * 0.7, s.x + 11, s.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = PALETTE.fireCore;
        ctx.beginPath();
        ctx.moveTo(s.x - 6, s.y);
        ctx.quadraticCurveTo(s.x - 6, s.y - fh * 0.45, s.x, s.y - fh * 0.6);
        ctx.quadraticCurveTo(s.x + 6, s.y - fh * 0.45, s.x + 6, s.y);
        ctx.closePath();
        ctx.fill();
      }
      // Fuel bar above the fire: the player reads at a glance whether
      // the fire lasts the night (F feeds it 1 wood for +20s).
      const maxFuel = big ? FUEL.beaconFuel : FUEL.campfireFuel;
      const fuelFrac = Math.max(0, Math.min(1, (s.fuel || 0) / maxFuel));
      const barW = big ? 56 : 44;
      const barY = s.y - (big ? 78 : 50);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, s.x - barW / 2, barY, barW, 6, 3);
      ctx.fill();
      if (fuelFrac > 0) {
        ctx.fillStyle = fuelFrac < 0.25 ? '#e5534b' : '#ffd94d';
        roundRect(ctx, s.x - barW / 2 + 1, barY + 1, Math.max(3, (barW - 2) * fuelFrac), 4, 2);
        ctx.fill();
      }
      if (big) {
        ctx.fillStyle = '#f2f0e4';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        outlinedText(ctx, 'SIGNAL BEACON', s.x, s.y + 34);
        ctx.textAlign = 'left';
      }
      return;
    }
    if (s.kind === 'shelter') {
      ctx.fillStyle = '#7a5a34';
      ctx.beginPath();
      ctx.moveTo(s.x - 42, s.y + 12);
      ctx.lineTo(s.x, s.y - 34);
      ctx.lineTo(s.x + 42, s.y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a8814e';
      ctx.beginPath();
      ctx.moveTo(s.x - 26, s.y + 12);
      ctx.lineTo(s.x, s.y - 20);
      ctx.lineTo(s.x + 26, s.y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2c2118';
      ctx.beginPath();
      ctx.moveTo(s.x - 10, s.y + 12);
      ctx.lineTo(s.x, s.y - 8);
      ctx.lineTo(s.x + 10, s.y + 12);
      ctx.closePath();
      ctx.fill();
      return;
    }
    // Spike trap.
    ctx.fillStyle = '#c9a86a';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(s.x + i * 11 - 5, s.y + 8);
      ctx.lineTo(s.x + i * 11, s.y - 14);
      ctx.lineTo(s.x + i * 11 + 5, s.y + 8);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawWolf(w, time, playerX, night) {
    const bob = Math.sin(time * 9 + w.x) * 2;
    // The wolf faces its prey, not the centre of the screen.
    const dir = playerX >= w.x ? 1 : -1;
    // A pale rim keeps the silhouette readable against dark night grass.
    ctx.strokeStyle = PALETTE.wolfRim;
    ctx.lineWidth = 2;
    ctx.fillStyle = PALETTE.wolf;
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + bob, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w.x + dir * 22, w.y - 8 + bob, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w.x + dir * 18, w.y - 16 + bob);
    ctx.lineTo(w.x + dir * 14, w.y - 26 + bob);
    ctx.lineTo(w.x + dir * 24, w.y - 18 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w.x - dir * 24, w.y + bob);
    ctx.quadraticCurveTo(w.x - dir * 38, w.y - 12 + bob, w.x - dir * 30, w.y - 18 + bob);
    ctx.quadraticCurveTo(w.x - dir * 34, w.y - 4 + bob, w.x - dir * 24, w.y + 4 + bob);
    ctx.fill();
    // Bigger eye with a dark outline: the threat must read at a glance.
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(w.x + dir * 25, w.y - 10 + bob, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.wolfEye;
    ctx.beginPath();
    ctx.arc(w.x + dir * 25, w.y - 10 + bob, 3.6, 0, Math.PI * 2);
    ctx.fill();
    if (night && w.state === 'hunt') {
      ctx.fillStyle = '#ff6b5e';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      outlinedText(ctx, '!', w.x, w.y - 34);
      ctx.textAlign = 'left';
    }
    if (w.hp < WOLF.health) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      roundRect(ctx, w.x - 18, w.y - 34, 36, 5, 2);
      ctx.fill();
      ctx.fillStyle = '#e5534b';
      roundRect(ctx, w.x - 17, w.y - 33, 34 * (w.hp / WOLF.health), 3, 2);
      ctx.fill();
    }
  }

  function drawPlayer(p, time) {
    const bob = p.moving ? Math.sin(time * 12) * 2 : Math.sin(time * 2) * 1;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 16, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = PALETTE.playerCloak;
    ctx.beginPath();
    ctx.moveTo(p.x - 13, p.y + 14);
    ctx.quadraticCurveTo(p.x - 15, p.y - 6 + bob, p.x, p.y - 12 + bob);
    ctx.quadraticCurveTo(p.x + 15, p.y - 6 + bob, p.x + 13, p.y + 14);
    ctx.closePath();
    ctx.fill();
    // Head + hood.
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 16 + bob, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.playerCloak;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 18 + bob, 9, Math.PI, 0);
    ctx.fill();
    // Axe, raised while swinging.
    const swingA = p.swing > 0 ? (0.28 - p.swing) / 0.28 : 0;
    const axeAngle = -0.6 + swingA * 2.2;
    ctx.save();
    ctx.translate(p.x + p.dir * 12, p.y - 2 + bob);
    ctx.rotate(p.dir * axeAngle);
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(p.dir * 16, -14);
    ctx.stroke();
    ctx.fillStyle = '#c9d2d8';
    ctx.beginPath();
    ctx.moveTo(p.dir * 16, -18);
    ctx.lineTo(p.dir * 26, -10);
    ctx.lineTo(p.dir * 16, -6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Lantern glow in hand.
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.arc(p.x - p.dir * 12, p.y + 2 + bob, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Invulnerability is a steady golden ring, never a blink: the old
    // 6 Hz opacity flash was a photosensitivity risk.
    if (p.invuln > 0) {
      ctx.strokeStyle = '#ffd94d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 2, 24, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawSky(state, light) {
    // Sun / moon arc across the top, and stars at night.
    const t = state.dayTime / DAY.length;
    const sx = 90 + t * (FIELD.width - 180);
    const sy = 120 - Math.sin(t * Math.PI) * 70;
    if (light > 0.5) {
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 217, 77, 0.35)';
      ctx.beginPath();
      ctx.arc(sx, sy, 40, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e8ecf2';
      ctx.beginPath();
      ctx.arc(sx, sy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(8,14,34,0.8)';
      ctx.beginPath();
      ctx.arc(sx + 8, sy - 4, 17, 0, Math.PI * 2);
      ctx.fill();
      if (!stars) stars = makeStars();
      ctx.globalAlpha = 0.6 + 0.3 * Math.abs(Math.sin(state.time * 0.7));
      ctx.drawImage(stars, 0, 0);
      ctx.globalAlpha = 1;
    }
    // Drifting clouds by day.
    if (light > 0.5) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 3; i++) {
        const cx = ((state.time * 6 + i * 430) % (FIELD.width + 240)) - 120;
        const cy = 56 + i * 34;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 52, 15, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 34, cy + 4, 38, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // The build toolbar only changes when the inventory changes.
  let toolbarKey = '';
  let toolbarRows = [];
  function toolbar(inv) {
    const key = JSON.stringify(inv);
    if (key === toolbarKey) return toolbarRows;
    toolbarKey = key;
    toolbarRows = BUILD_ORDER.map((kind) => {
      const b = BUILD[kind];
      const missing = Object.entries(b.cost)
        .filter(([k, v]) => (inv[k] ?? 0) < v)
        .map(([k, v]) => `${v - (inv[k] ?? 0)} ${k}`);
      return {
        kind,
        label: `[${b.key}] ${b.label}`,
        cost: Object.entries(b.cost).map(([k, v]) => `${v} ${k}`).join(' + '),
        afford: missing.length === 0,
        missing: missing.join(', '),
      };
    });
    return toolbarRows;
  }

  // Message pill width, cached per message string.
  let msgKey = '';
  let msgWidth = 0;

  function drawHud(state, best) {
    const night = state.dayTime >= DAY.nightStart;
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, 12, 10, 300, 86, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const dayLabel = state.day <= 5
      ? `Day ${state.day} of 5 — ${night ? 'Night' : 'Day'}`
      : `Day ${state.day} — survived!`;
    ctx.fillText(dayLabel, 24, 32);
    // Day-progress bar with a sun/moon marker.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 24, 40, 276, 8, 4);
    ctx.fill();
    ctx.fillStyle = night ? '#c9d2e8' : '#ffd94d';
    roundRect(ctx, 24, 40, 276 * (state.dayTime / DAY.length), 8, 4);
    ctx.fill();
    bar(ctx, 24, 54, 132, 18, state.health / STATS.maxHealth, PALETTE.health, 'HP', Math.ceil(state.health));
    bar(ctx, 164, 54, 136, 18, state.hunger / STATS.maxHunger, PALETTE.hunger, 'Food', Math.ceil(state.hunger));

    // Score, top right.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, FIELD.width - 212, 10, 200, 52, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Score ${state.score}`, FIELD.width - 24, 31);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`Best ${best}`, FIELD.width - 24, 50);

    // Inventory + build toolbar, bottom.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, 12, FIELD.height - 64, FIELD.width - 24, 52, 10);
    ctx.fill();
    const inv = [
      ['Wood', state.inv.wood, '#a8814e'],
      ['Stone', state.inv.stone, '#9aa3b2'],
      ['Berries', state.inv.food, '#c94f6d'],
      ['Fibre', state.inv.fiber, '#8fae62'],
    ];
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px system-ui, sans-serif';
    let x = 28;
    for (const [label, count, color] of inv) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 8, FIELD.height - 38, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(`${label} ${count}`, x + 22, FIELD.height - 33);
      x += 128;
    }
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Q eat berry', x + 8, FIELD.height - 33);
    let bx = 700;
    for (const row of toolbar(state.inv)) {
      ctx.fillStyle = row.afford ? 'rgba(255,217,77,0.22)' : 'rgba(255,255,255,0.07)';
      roundRect(ctx, bx, FIELD.height - 56, 132, 36, 8);
      ctx.fill();
      ctx.strokeStyle = row.afford ? '#ffd94d' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      roundRect(ctx, bx, FIELD.height - 56, 132, 36, 8);
      ctx.stroke();
      ctx.fillStyle = row.afford ? PALETTE.hudText : PALETTE.hudMuted;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      // Affordability is text, not colour alone: a tick, or what is missing.
      ctx.fillText(row.afford ? `✓ ${row.label}` : row.label, bx + 66, FIELD.height - 42);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(row.afford ? row.cost : `need ${row.missing}`, bx + 66, FIELD.height - 28);
      bx += 140;
    }
    ctx.textAlign = 'left';

    // Message line. The font is set BEFORE measuring, or the pill ends
    // up ~25% too narrow and the text spills past its edges.
    if (state.messageTime > 0 && state.message) {
      ctx.font = 'bold 14px system-ui, sans-serif';
      if (state.message !== msgKey) {
        msgKey = state.message;
        msgWidth = ctx.measureText(state.message).width + 28;
      }
      ctx.fillStyle = 'rgba(16,22,18,0.8)';
      roundRect(ctx, (FIELD.width - msgWidth) / 2, FIELD.height - 108, msgWidth, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.fillText(state.message, FIELD.width / 2, FIELD.height - 88);
      ctx.textAlign = 'left';
    }

    // Feed hint: a fire nearby is burning low (or out) and the player
    // has wood — F feeds it. The bar above the fire shows the same.
    let lowFire = null;
    for (const st of state.structures) {
      if (st.kind !== 'campfire' && st.kind !== 'beacon') continue;
      const d = Math.hypot(st.x - state.player.x, st.y - state.player.y);
      if (d < FUEL.feedRange && ((st.fuel || 0) < 20 || !st.lit)) { lowFire = st; break; }
    }
    if (lowFire && state.inv.wood > 0) {
      const hint = 'F feed the fire — 1 wood';
      ctx.font = 'bold 14px system-ui, sans-serif';
      const hintW = ctx.measureText(hint).width + 28;
      ctx.fillStyle = 'rgba(16,22,18,0.8)';
      roundRect(ctx, (FIELD.width - hintW) / 2, FIELD.height - 148, hintW, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.textAlign = 'center';
      ctx.fillText(hint, FIELD.width / 2, FIELD.height - 128);
      ctx.textAlign = 'left';
    }
  }

  function drawPanel(title, lines, accent, footer) {
    ctx.fillStyle = 'rgba(8, 14, 20, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = 'rgba(20, 28, 24, 0.94)';
    roundRect(ctx, 340, 150, 600, 380, 16);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    roundRect(ctx, 340, 150, 600, 380, 16);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 640, 230);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '17px system-ui, sans-serif';
    let y = 280;
    for (const line of lines) {
      ctx.fillText(line, 640, y);
      y += 30;
    }
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(footer || 'Press Enter to continue', 640, 500);
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best) {
    const light = state.dayTime < 4 ? 0.55 + (state.dayTime / 4) * 0.45
      : state.dayTime < 52 ? 1
      : state.dayTime < DAY.nightStart ? 1 - ((state.dayTime - 52) / 8) * 0.75
      : state.dayTime < 82 ? 0.25
      : 0.25 + ((state.dayTime - 82) / 8) * 0.75;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#10160f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale.x, 0, 0, scale.y, scale.ox, scale.oy);
    drawGround(state, light);
    drawSky(state, light);
    for (const n of state.nodes) drawNode(n, state.time);
    for (const s of state.structures) drawStructure(s, state.time);
    for (const w of state.wolves) drawWolf(w, state.time, state.player.x, light < 0.85);
    drawPlayer(state.player, state.time);
    // Particles.
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Floating text.
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      ctx.globalAlpha = Math.max(0, f.life / 1.4);
      ctx.fillStyle = f.color;
      outlinedText(ctx, f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    // Night darkness, with warm pools of light around every fire and the
    // lantern — drawn from pre-rendered glow sprites, no compositing switch.
    if (light < 0.85) {
      ctx.fillStyle = `rgba(8, 14, 34, ${(0.85 - light) * 0.72})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      if (!glowWarm) glowWarm = makeGlow('rgba(255, 170, 60, 0.55)');
      if (!glowLantern) glowLantern = makeGlow('rgba(255, 210, 110, 0.5)');
      for (const s of state.structures) {
        if ((s.kind === 'campfire' || s.kind === 'beacon') && s.lit) {
          const r = s.kind === 'beacon' ? 380 : 260;
          ctx.drawImage(glowWarm, s.x - r / 2, s.y - r / 2, r, r);
        }
      }
      ctx.drawImage(glowLantern, state.player.x - 90, state.player.y - 90, 180, 180);
    }
    drawHud(state, best);

    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(8, 14, 20, 0.75)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('EMBERFALL VALE', 640, 250);
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Survive five days on a wild island. Gather by day,', 640, 300);
      ctx.fillText('keep the fire lit — the wolves hunt by night.', 640, 328);
      ctx.fillStyle = '#e8ecdf';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('WASD / arrows move · E or click swing axe · Q eat berries', 640, 380);
      ctx.fillText('1 Campfire · 2 Shelter · 3 Spike trap · 4 Signal beacon · F feed fire · P pause', 640, 406);
      ctx.fillText('H status · M mute · Enter or click to begin', 640, 432);
      ctx.fillStyle = '#ffd94d';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('Press Enter to begin', 640, 490);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The island waits. The fire does not.', 'Wolves will not wait either.'], '#ffd94d', 'Press Enter or Escape to resume · H for controls');
    } else if (screen === SCREEN_OVER) {
      drawPanel('YOU DID NOT SURVIVE', [
        `You lasted ${state.day - 1} day${state.day - 1 === 1 ? '' : 's'} — score ${state.score}.`,
        `Gathered ${state.gathered} times, built ${state.built} things,`,
        `drove off ${state.wolvesRepelled} wolves.`,
      ], '#e5534b');
    } else if (screen === SCREEN_WIN) {
      drawPanel('DAWN OF DAY 6', [
        'Five nights survived. The beacon smoke curls',
        `into a clear sky — score ${state.score}.`,
        'Emberfall Vale is yours.',
      ], '#7dd87d');
    }
  }

  return { draw, resize };
}
