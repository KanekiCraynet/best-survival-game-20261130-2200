// Emberfall Vale — pure simulation, no DOM.
// createWorld(random) builds the island and steps it forward; the renderer
// only reads state, the input layer only calls step/swing/eat/tryBuild/feedFire.
import {
  BUILD,
  DAY,
  FIELD,
  FIRE,
  FUEL,
  LAKE,
  NODES,
  PLAYER,
  STATS,
  TRAP_DAMAGE,
  WOLF,
} from './config.js';

export const EVENT_OVER = 1;
export const EVENT_WIN = 2;
export const EVENT_HURT = 4;
export const EVENT_GATHER = 8;
export const EVENT_BUILD = 16;
export const EVENT_WOLF_HIT = 32;
export const EVENT_GROWL = 64;
export const EVENT_DAY = 128;
export const EVENT_PICKUP = 256;

const NODE_RESOURCE = { tree: 'wood', rock: 'stone', bush: 'food', grass: 'fiber' };
const NODE_PARTICLE = { tree: '#3f8a3d', rock: '#8d8d96', bush: '#c94f6d', grass: '#8fae62' };
const DECOR_HUES = ['#e8a0b4', '#f2d06b', '#c9b8e8'];
const EMBER_COLORS = ['#ff9a3c', '#ffd94d', '#ff6b3c'];
const SPAWN = { x: 640, y: 380 };

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function inLake(x, y) {
  const dx = (x - LAKE.x) / LAKE.rx;
  const dy = (y - LAKE.y) / LAKE.ry;
  return dx * dx + dy * dy < 1;
}

export function createWorld(random) {
  // A spot is usable when it is out of the lake, 90px clear of the spawn
  // point, and 70px clear of every other node (55px for grass).
  function farEnough(x, y, kind, nodes) {
    if (inLake(x, y)) return false;
    if (Math.hypot(x - SPAWN.x, y - SPAWN.y) < 90) return false;
    const minD = kind === 'grass' ? 55 : 70;
    for (const n of nodes) {
      if (Math.hypot(x - n.x, y - n.y) < minD) return false;
    }
    return true;
  }

  function placeOne(kind, nodes) {
    const def = NODES[kind];
    for (let attempt = 0; attempt < 400; attempt++) {
      const x = random.range(70, FIELD.width - 70);
      const y = random.range(90, FIELD.height - 60);
      if (!farEnough(x, y, kind, nodes)) continue;
      const node = {
        kind,
        x,
        y,
        hp: def.hits,
        maxHp: def.hits,
        radius: def.radius,
        sway: random.range(0, Math.PI * 2),
      };
      nodes.push(node);
      return node;
    }
    return null;
  }

  function placeNodes(nodes, decorations) {
    const targets = [['tree', 14], ['rock', 9], ['bush', 10], ['grass', 12]];
    for (const [kind, count] of targets) {
      for (let i = 0; i < count; i++) placeOne(kind, nodes);
    }
    for (let i = 0; i < 46; i++) {
      const x = random.range(30, FIELD.width - 30);
      const y = random.range(70, FIELD.height - 20);
      if (inLake(x, y)) continue;
      decorations.push({
        kind: random.pick(['flower', 'pebble', 'mushroom']),
        x,
        y,
        hue: random.pick(DECOR_HUES),
      });
    }
  }

  function makeState() {
    const nodes = [];
    const decorations = [];
    placeNodes(nodes, decorations);
    return {
      day: 1,
      dayTime: 8,
      health: STATS.maxHealth,
      hunger: STATS.maxHunger,
      inv: { wood: 0, stone: 0, food: 2, fiber: 0 },
      gathered: 0,
      built: 0,
      wolvesRepelled: 0,
      score: 0,
      player: { x: SPAWN.x, y: SPAWN.y, dir: 1, swing: 0, swingCd: 0, invuln: 0, moving: false },
      nodes,
      structures: [],
      wolves: [],
      particles: [],
      floaters: [],
      decorations,
      message: '',
      messageTime: 0,
      wolfTimer: 6,
      respawnTimer: 18,
      warnedLowHp: false,
      warnedLowHunger: false,
      over: false,
      won: false,
      time: 0,
      onSay: null,
    };
  }

  let state = makeState();

  function say(text, important = false) {
    state.message = text;
    state.messageTime = 4;
    if (typeof state.onSay === 'function') state.onSay(text, important);
  }

  function burst(x, y, color, count = 10, speed = 70) {
    for (let i = 0; i < count; i++) {
      const life = random.range(0.4, 0.9);
      state.particles.push({
        x,
        y,
        vx: random.range(-speed, speed),
        vy: random.range(-speed, speed),
        life,
        maxLife: life,
        color,
        size: random.range(2, 4),
      });
    }
  }

  function floater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 1.4, maxLife: 1.4 });
  }

  // True when a point is in the lake, out of bounds, or inside a tree/rock.
  function blockedAt(x, y) {
    if (x < 24 || x > FIELD.width - 24 || y < 64 || y > FIELD.height - 24) return true;
    if (inLake(x, y)) return true;
    for (const n of state.nodes) {
      if (n.kind !== 'tree' && n.kind !== 'rock') continue;
      const limit = n.radius * 0.7 + PLAYER.radius * 0.6;
      if (dist2(x, y, n.x, n.y) < limit * limit) return true;
    }
    return false;
  }

  // Nearest lit fire to (x, y) plus its squared distance, or null.
  function nearestFire(x, y) {
    let best = null;
    let bestD2 = Infinity;
    for (const s of state.structures) {
      if ((s.kind === 'campfire' || s.kind === 'beacon') && s.lit) {
        const d2 = dist2(x, y, s.x, s.y);
        if (d2 < bestD2) {
          best = s;
          bestD2 = d2;
        }
      }
    }
    return best ? { fire: best, s: best, dist2: bestD2 } : null;
  }

  function inFireWarmth(x, y) {
    for (const s of state.structures) {
      if ((s.kind === 'campfire' || s.kind === 'beacon') && s.lit) {
        const r = FIRE[s.kind].regenRange;
        if (dist2(x, y, s.x, s.y) < r * r) return true;
      }
    }
    return false;
  }

  function nearShelter(x, y) {
    for (const s of state.structures) {
      if (s.kind === 'shelter' && dist2(x, y, s.x, s.y) < STATS.shelterRange * STATS.shelterRange) {
        return true;
      }
    }
    return false;
  }

  // Nearest node whose (centre distance minus node radius) is under maxRange.
  function nearestNode(maxRange) {
    let best = null;
    let bestD = Infinity;
    for (const n of state.nodes) {
      const d = Math.hypot(n.x - state.player.x, n.y - state.player.y) - n.radius;
      if (d < maxRange && d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  }

  function nearestWolfAt(x, y, maxRange) {
    let best = null;
    let bestD2 = Infinity;
    const limit = maxRange * maxRange;
    for (const w of state.wolves) {
      const d2 = dist2(w.x, w.y, x, y);
      if (d2 < limit && d2 < bestD2) {
        best = w;
        bestD2 = d2;
      }
    }
    return best;
  }

  function nearestWolf(maxRange) {
    return nearestWolfAt(state.player.x, state.player.y, maxRange);
  }

  function removeNode(node) {
    const i = state.nodes.indexOf(node);
    if (i !== -1) {
      state.nodes[i] = state.nodes[state.nodes.length - 1];
      state.nodes.pop();
    }
  }

  function removeWolf(wolf) {
    const i = state.wolves.indexOf(wolf);
    if (i !== -1) {
      state.wolves[i] = state.wolves[state.wolves.length - 1];
      state.wolves.pop();
    }
  }

  function spawnWolf() {
    const edge = random.int(0, 3);
    let x;
    let y;
    if (edge === 0) {
      x = 40;
      y = random.range(60, FIELD.height - 40);
    } else if (edge === 1) {
      x = FIELD.width - 40;
      y = random.range(60, FIELD.height - 40);
    } else if (edge === 2) {
      y = 60;
      x = random.range(40, FIELD.width - 40);
    } else {
      y = FIELD.height - 40;
      x = random.range(40, FIELD.width - 40);
    }
    state.wolves.push({ x, y, hp: WOLF.health, attackCd: 0, state: 'hunt', howl: random.range(0, 2) });
  }

  function stepWolves(dt) {
    let events = 0;
    for (let i = state.wolves.length - 1; i >= 0; i--) {
      const w = state.wolves[i];
      w.attackCd = Math.max(0, w.attackCd - dt);
      w.howl = Math.max(0, w.howl - dt);
      const fire = nearestFire(w.x, w.y);
      const fleeRange = fire ? FIRE[fire.fire.kind].fleeRange : 0;
      const nearFire = fire !== null && fire.dist2 < fleeRange * fleeRange;
      if (nearFire && w.state !== 'flee') {
        w.state = 'flee';
        say('The firelight drives a wolf back!');
      } else if (!nearFire && w.state === 'flee'
        && dist2(w.x, w.y, state.player.x, state.player.y) > 320 * 320) {
        w.state = 'hunt';
      }
      const speed = (isNight() ? WOLF.nightSpeed : WOLF.speed) * (w.state === 'flee' ? 1.25 : 1);
      let tx;
      let ty;
      if (w.state === 'flee') {
        if (fire) {
          tx = w.x - fire.fire.x;
          ty = w.y - fire.fire.y;
        } else {
          tx = w.x - state.player.x;
          ty = w.y - state.player.y;
        }
      } else {
        tx = state.player.x - w.x;
        ty = state.player.y - w.y;
      }
      const len = Math.hypot(tx, ty) || 1;
      const vx = (tx / len) * speed * dt;
      const vy = (ty / len) * speed * dt;
      // Slide along the lake shore: try x first, then y.
      if (!inLake(w.x + vx, w.y)) w.x += vx;
      if (!inLake(w.x, w.y + vy)) w.y += vy;
      if (w.state === 'hunt' && w.attackCd <= 0 && state.player.invuln <= 0
        && dist2(w.x, w.y, state.player.x, state.player.y) < WOLF.biteRange * WOLF.biteRange) {
        w.attackCd = WOLF.attackCooldown;
        state.health -= WOLF.damage;
        state.player.invuln = PLAYER.invuln;
        burst(state.player.x, state.player.y, '#e5534b', 10);
        floater(state.player.x, state.player.y - 24, '-12', '#ff6b5e');
        say('Bitten! Get to the firelight — or swing your axe (E / click).', true);
        events |= EVENT_HURT;
      }
      if (dist2(w.x, w.y, state.player.x, state.player.y) > 900 * 900) {
        state.wolves[i] = state.wolves[state.wolves.length - 1];
        state.wolves.pop();
      }
    }
    return events;
  }

  function step(dt, move) {
    if (state.over || state.won) return 0;
    let events = 0;
    state.time += dt;
    const p = state.player;
    p.swingCd = Math.max(0, p.swingCd - dt);
    p.swing = Math.max(0, p.swing - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    state.messageTime = Math.max(0, state.messageTime - dt);

    // 2. Movement, one axis at a time — an axis only moves when its
    // destination is not blocked.
    const mx = move ? (move.x || 0) : 0;
    const my = move ? (move.y || 0) : 0;
    const dx = mx * PLAYER.speed * dt;
    const dy = my * PLAYER.speed * dt;
    if (!blockedAt(p.x + dx, p.y)) p.x += dx;
    if (!blockedAt(p.x, p.y + dy)) p.y += dy;
    p.moving = mx !== 0 || my !== 0;
    if (mx > 0) p.dir = 1;
    else if (mx < 0) p.dir = -1;

    // 3. Hunger / health.
    const night = isNight();
    const drain = night ? STATS.hungerDrainNight : STATS.hungerDrainDay;
    state.hunger = Math.max(0, state.hunger - drain * dt);
    if (state.hunger <= 0) {
      state.health -= STATS.starveDamage * dt;
    } else if (state.health < STATS.maxHealth) {
      if (inFireWarmth(p.x, p.y)) {
        state.health = Math.min(STATS.maxHealth, state.health + STATS.fireRegen * dt);
      } else if (night && nearShelter(p.x, p.y)) {
        state.health = Math.min(STATS.maxHealth, state.health + STATS.shelterRegen * dt);
      }
    }
    if (state.health < STATS.lowThreshold && !state.warnedLowHp) {
      state.warnedLowHp = true;
      say('Health low — eat berries or stand by the fire!', true);
    }
    if (state.health > 30) state.warnedLowHp = false;
    if (state.hunger < STATS.lowThreshold && !state.warnedLowHunger) {
      state.warnedLowHunger = true;
      say('Hunger low — pick berries before you starve!', true);
    }
    if (state.hunger > 30) state.warnedLowHunger = false;

    // 4. Fuel — fires only burn at night.
    if (night) {
      for (const s of state.structures) {
        if ((s.kind === 'campfire' || s.kind === 'beacon') && s.lit) {
          s.fuel -= dt;
          if (s.fuel <= 0) {
            s.fuel = 0;
            s.lit = false;
            say(s.kind === 'beacon'
              ? 'The beacon has gone out — feed it wood (F)!'
              : 'The campfire has gone out — feed it wood (F)!', true);
          }
        }
      }
    }

    // 5. Wolves — night only.
    if (night) {
      state.wolfTimer -= dt;
      const cap = 1 + Math.min(3, state.day);
      if (state.wolfTimer <= 0 && state.wolves.length < cap) {
        state.wolfTimer = random.range(7, 11);
        spawnWolf();
        events |= EVENT_GROWL;
        say('Something moves in the dark…', true);
      }
    } else if (state.wolves.length > 0) {
      state.wolves.length = 0;
      state.wolfTimer = 6;
    }
    events |= stepWolves(dt);

    // 6. Traps.
    for (let i = state.structures.length - 1; i >= 0; i--) {
      const s = state.structures[i];
      if (s.kind !== 'trap') continue;
      const w = nearestWolfAt(s.x, s.y, 44);
      if (!w) continue;
      w.hp -= TRAP_DAMAGE;
      state.structures[i] = state.structures[state.structures.length - 1];
      state.structures.pop();
      if (w.hp <= 0) {
        removeWolf(w);
        state.wolvesRepelled += 1;
        state.score += 15;
        say('A trap caught a wolf! +15');
      }
    }

    // 7. Node regrowth.
    if (state.nodes.length < 30) {
      state.respawnTimer -= dt;
      if (state.respawnTimer <= 0) {
        state.respawnTimer = 18;
        placeOne(random.pick(['tree', 'rock', 'bush', 'grass']), state.nodes);
      }
    }

    // 8. Particles, floaters, fire embers.
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.vy += 60 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        state.particles[i] = state.particles[state.particles.length - 1];
        state.particles.pop();
      }
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.y -= 26 * dt;
      f.life -= dt;
      if (f.life <= 0) {
        state.floaters[i] = state.floaters[state.floaters.length - 1];
        state.floaters.pop();
      }
    }
    for (const s of state.structures) {
      if ((s.kind === 'campfire' || s.kind === 'beacon') && s.lit
        && state.particles.length < 200 && random.next() < 0.25) {
        const life = random.range(0.5, 1.0);
        state.particles.push({
          x: s.x + random.range(-8, 8),
          y: s.y - 6,
          vx: random.range(-6, 6),
          vy: random.range(-42, -20),
          life,
          maxLife: life,
          color: random.pick(EMBER_COLORS),
          size: random.range(1.5, 3),
        });
      }
    }

    // 9. Death — checked BEFORE the day rolls over.
    if (state.health <= 0) {
      state.health = 0;
      state.over = true;
      return events | EVENT_OVER;
    }

    // 10. Clock.
    state.dayTime += dt;
    if (state.dayTime >= DAY.length) {
      state.dayTime = 0;
      state.day += 1;
      state.score += 100;
      if (state.day >= DAY.winDay) {
        state.won = true;
        state.score += 200;
        return events | EVENT_WIN;
      }
      say(`Day ${state.day} — you survived the night. +100`, true);
      events |= EVENT_DAY;
    }
    return events;
  }

  function swing() {
    if (state.player.swingCd > 0 || state.over || state.won) return 0;
    state.player.swingCd = PLAYER.swingCooldown;
    state.player.swing = 0.28;
    const p = state.player;
    // Wolves first: nearest one inside axe range plus its own radius.
    const w = nearestWolf(PLAYER.swingRange + WOLF.radius);
    if (w) {
      w.hp -= PLAYER.axeDamage;
      const dx = w.x - p.x;
      const dy = w.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      w.x += (dx / len) * 34;
      w.y += (dy / len) * 34;
      burst(w.x, w.y, '#e5534b', 8);
      floater(w.x, w.y - 24, '-15', '#ff6b5e');
      if (w.hp <= 0) {
        removeWolf(w);
        state.wolvesRepelled += 1;
        state.score += 15;
        say('Wolf driven off! +15');
      }
      return EVENT_WOLF_HIT;
    }
    const n = nearestNode(PLAYER.swingRange);
    if (n) {
      n.hp -= 1;
      burst(n.x, n.y - 10, NODE_PARTICLE[n.kind], 6);
      if (n.hp <= 0) {
        const def = NODES[n.kind];
        const resource = NODE_RESOURCE[n.kind];
        state.inv[resource] += def.yield;
        floater(n.x, n.y - 30, `+${def.yield} ${resource}`, '#ffd94d');
        state.gathered += 1;
        state.score += 5;
        removeNode(n);
        return EVENT_GATHER | EVENT_PICKUP;
      }
      return EVENT_GATHER;
    }
    return 0;
  }

  function eat() {
    if (state.over || state.won) return false;
    if (state.inv.food <= 0) {
      say('No berries — pick a bush first (E near it).');
      return false;
    }
    if (state.hunger >= STATS.maxHunger && state.health >= STATS.maxHealth) {
      say('Already full and healthy.');
      return false;
    }
    state.inv.food -= 1;
    state.hunger = Math.min(STATS.maxHunger, state.hunger + STATS.berryHunger);
    state.health = Math.min(STATS.maxHealth, state.health + STATS.berryHealth);
    burst(state.player.x, state.player.y - 10, '#e8a0b4', 8);
    return true;
  }

  function canAfford(cost) {
    return Object.entries(cost).every(([k, v]) => (state.inv[k] ?? 0) >= v);
  }

  function missingFor(cost) {
    return Object.entries(cost)
      .filter(([k, v]) => (state.inv[k] ?? 0) < v)
      .map(([k, v]) => `${v - (state.inv[k] ?? 0)} ${k}`);
  }

  function tryBuild(kind) {
    const b = BUILD[kind];
    if (!b) return 0;
    if (state.over || state.won) return 0;
    if (!canAfford(b.cost)) {
      say(`Need ${missingFor(b.cost).join(', ')} more for a ${b.label}.`, true);
      return 0;
    }
    const p = state.player;
    const x = Math.max(50, Math.min(FIELD.width - 50, p.x + p.dir * 56));
    const y = Math.max(80, Math.min(FIELD.height - 40, p.y + 30));
    if (inLake(x, y)) {
      say('Too wet to build here.');
      return 0;
    }
    for (const [k, v] of Object.entries(b.cost)) state.inv[k] -= v;
    const lit = kind === 'campfire' || kind === 'beacon';
    const fuel = kind === 'campfire' ? FUEL.campfireFuel
      : kind === 'beacon' ? FUEL.beaconFuel : 0;
    state.structures.push({ kind, x, y, lit, fuel });
    state.built += 1;
    state.score += 25;
    burst(x, y - 10, '#ffd94d', 12);
    say(kind === 'beacon'
      ? `${b.label} built! +25 — its light holds the night back.`
      : `${b.label} built! +25`);
    return EVENT_BUILD;
  }

  function feedFire() {
    let best = null;
    let bestD2 = Infinity;
    for (const s of state.structures) {
      if (s.kind !== 'campfire' && s.kind !== 'beacon') continue;
      const d2 = dist2(state.player.x, state.player.y, s.x, s.y);
      if (d2 < FUEL.feedRange * FUEL.feedRange && d2 < bestD2) {
        best = s;
        bestD2 = d2;
      }
    }
    if (!best) {
      say('No fire nearby to feed.');
      return false;
    }
    if (state.inv.wood < FUEL.feedWood) {
      say('Need wood to feed the fire.');
      return false;
    }
    state.inv.wood -= FUEL.feedWood;
    const wasLit = best.lit;
    best.fuel = Math.min(best.fuel + FUEL.feedSeconds, FUEL.fuelCap);
    if (!wasLit) {
      best.lit = true;
      say('The fire catches again. +20s of light.');
    } else {
      say('Fed the fire. +20s of light.');
    }
    return true;
  }

  function isNight() {
    return state.dayTime >= DAY.nightStart;
  }

  function lightLevel() {
    if (state.dayTime < 4) return 0.55 + (state.dayTime / 4) * 0.45;
    if (state.dayTime < 52) return 1;
    if (state.dayTime < DAY.nightStart) return 1 - ((state.dayTime - 52) / 8) * 0.75;
    if (state.dayTime < 82) return 0.25;
    return 0.25 + ((state.dayTime - 82) / 8) * 0.75;
  }

  function reset() {
    const savedOnSay = state.onSay;
    const fresh = makeState();
    for (const k of Object.keys(state)) {
      if (!(k in fresh)) delete state[k];
    }
    Object.assign(state, fresh);
    state.onSay = savedOnSay;
  }

  return {
    state,
    reset,
    step,
    swing,
    eat,
    tryBuild,
    feedFire,
    canAfford,
    missingFor,
    isNight,
    lightLevel,
    nearestNode,
    nearestWolf,
    nearestFire,
    inFireWarmth,
    spawnWolf,
    say,
  };
}
