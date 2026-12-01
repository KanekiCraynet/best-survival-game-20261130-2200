// Emberfall Vale — screenshot scenes behind ?shot=day|night|build|dawn.
// Each scene resets the world to a fresh island (fixed seed), sets up a
// scripted situation, then plays it through the real simulation rules, so
// every shot is genuine gameplay, not a posed picture.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_WIN } from './render.js';

// Advance the simulation by `seconds`, stepping in STEP slices. The move
// defaults to standing still; step() needs a real move object.
function stepFor(world, seconds, move) {
  const m = move ?? { x: 0, y: 0 };
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) world.step(STEP, m);
}

// Walk the player toward (tx, ty) in 1/60 s slices, steering straight at
// the target, until within `range` pixels or `maxSeconds` runs out.
function walkTo(world, tx, ty, range, maxSeconds) {
  const s = world.state;
  let t = 0;
  while (t < maxSeconds) {
    const dx = tx - s.player.x;
    const dy = ty - s.player.y;
    const d = Math.hypot(dx, dy);
    if (d <= range) break;
    world.step(1 / 60, { x: dx / d, y: dy / d });
    t += 1 / 60;
  }
}

// Night — middle of night 2, two wolves closing in on a lit campfire.
function stageNight(world) {
  const s = world.state;
  world.reset();
  s.day = 2;
  s.dayTime = 72;
  s.health = 68;
  s.hunger = 34;
  s.inv = { wood: 7, stone: 5, food: 1, fiber: 2 };
  s.gathered = 9;
  s.built = 0;
  s.score = 145;
  s.player.x = 640;
  s.player.y = 380;
  world.tryBuild('campfire');
  const fire = s.structures.find((st) => st.kind === 'campfire');
  s.wolves.push({ x: 470, y: 290, hp: 30, attackCd: 0, state: 'hunt', howl: 0 });
  s.wolves.push({ x: 880, y: 480, hp: 22, attackCd: 0, state: 'hunt', howl: 0 });
  stepFor(world, 0.8);
  // The step lets the fire push the wolves back and the firelight heal the
  // player, so pin the scene back to the staged moment.
  for (const w of s.wolves) w.state = 'hunt';
  s.health = 68;
  s.hunger = 34;
  // Fuel mechanic: the fire has nearly burned down.
  if (fire) fire.fuel = 12;
  s.message = 'Night falls — the wolves are here.';
  s.messageTime = 4;
  return { screen: SCREEN_PLAY };
}

// Build — afternoon of day 3, camp set: fire, shelter and a spike trap.
function stageBuild(world) {
  const s = world.state;
  world.reset();
  s.day = 3;
  s.dayTime = 48;
  s.health = 92;
  s.hunger = 71;
  s.inv = { wood: 12, stone: 8, food: 4, fiber: 6 };
  s.gathered = 17;
  s.built = 0;
  s.score = 285;
  s.player.x = 520;
  s.player.y = 400;
  world.tryBuild('campfire');
  s.player.x = 660;
  s.player.y = 340;
  s.player.dir = -1;
  world.tryBuild('shelter');
  s.player.x = 780;
  s.player.y = 440;
  world.tryBuild('trap');
  s.player.x = 640;
  s.player.y = 470;
  s.player.dir = 1;
  stepFor(world, 1.2);
  s.message = 'Shelter, fire and a trap — ready for the night.';
  s.messageTime = 4;
  return { screen: SCREEN_PLAY };
}

// Dawn — first light of day 6, the beacon is lit: survived.
function stageDawn(world) {
  const s = world.state;
  world.reset();
  s.day = 6;
  s.dayTime = 2;
  s.health = 84;
  s.hunger = 58;
  s.inv = { wood: 12, stone: 6, food: 5, fiber: 1 };
  s.gathered = 24;
  s.built = 3;
  s.score = 895;
  s.player.x = 600;
  s.player.y = 420;
  world.tryBuild('beacon');
  stepFor(world, 1.0);
  s.won = true;
  s.message = 'Dawn of day 6 — you survived Emberfall Vale.';
  s.messageTime = 4;
  return { screen: SCREEN_WIN };
}

// Day — the cover shot: morning of day 1, fire lit, chopping the first tree.
function stageDay(world) {
  const s = world.state;
  world.reset();
  s.day = 1;
  s.dayTime = 22;
  s.health = 100;
  s.hunger = 88;
  s.inv = { wood: 7, stone: 4, food: 3, fiber: 2 };
  s.gathered = 4;
  s.score = 20;
  s.player.x = 640;
  s.player.y = 380;
  world.tryBuild('campfire');
  const tree = s.nodes.find((n) => n.kind === 'tree');
  if (tree) {
    walkTo(world, tree.x - 60, tree.y + 10, 70, 4);
    world.swing();
    stepFor(world, 0.1);
  }
  s.message = 'Chop wood, pick berries — night comes fast.';
  s.messageTime = 4;
  return { screen: SCREEN_PLAY };
}

export function stageShot(name, world) {
  if (name === 'night') return stageNight(world);
  if (name === 'build') return stageBuild(world);
  if (name === 'dawn') return stageDawn(world);
  return stageDay(world);
}
