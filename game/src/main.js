// Emberfall Vale — boot + main loop. Fixed-timestep simulation
// (STEP = 1/60 s, at most 5 steps per frame), rendering through
// createRenderer, input through createInput, sound through createAudio,
// simulation in world.js.
//
// URL parameters: ?shot=day|night|build|dawn (with &seed=N) renders a
// staged screenshot scene; ?seed=N seeds the island, otherwise the
// seed is random.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_BUILD,
  EVENT_DAY,
  EVENT_GATHER,
  EVENT_GROWL,
  EVENT_HURT,
  EVENT_OVER,
  EVENT_PICKUP,
  EVENT_WIN,
  EVENT_WOLF_HIT,
} from './world.js';
import {
  ACTION_BUILD_1,
  ACTION_BUILD_2,
  ACTION_BUILD_3,
  ACTION_BUILD_4,
  ACTION_CLICK,
  ACTION_CONFIRM,
  ACTION_EAT,
  ACTION_FEED,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_STATUS,
  ACTION_SWING,
  createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  SCREEN_WIN,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const MAX_STEPS = 5;
const SHOTS = ['day', 'night', 'build', 'dawn'];
const SAY_THROTTLE_MS = 800;
const WOLF_NEAR_DIST = 320;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const rawSeed = params.get('seed');
const seedNumber = rawSeed === null ? NaN : Number(rawSeed);
const seed = Number.isFinite(seedNumber)
  ? seedNumber >>> 0
  : Math.floor(Math.random() * 2 ** 32);
const shotParam = params.get('shot');
let shot = null;
if (shotParam !== null) {
  if (SHOTS.includes(shotParam)) {
    shot = shotParam;
  } else {
    console.warn(`Unknown shot "${shotParam}", using "day".`);
    shot = 'day';
  }
}

let world = null;
let renderer = null;
let input = null;
let audio = null;
let screen = SCREEN_TITLE;
let best = 0;
let accumulator = 0;
let last = 0;
let lastMenuDraw = 0;
let lastUnimportantSay = 0;

function loadBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch (err) {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch (err) {
    // The best score is nice to have; a blocked localStorage must
    // never break the game.
  }
}

function state() {
  return world.state ?? world;
}

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function wolvesNear() {
  const s = state();
  let count = 0;
  for (const w of s.wolves) {
    const dx = w.x - s.player.x;
    const dy = w.y - s.player.y;
    if (dx * dx + dy * dy <= WOLF_NEAR_DIST * WOLF_NEAR_DIST) count += 1;
  }
  return count;
}

function statusLine() {
  const s = state();
  const near = wolvesNear();
  return `Day ${s.day} ${world.isNight() ? 'night' : 'day'}, ` +
    `health ${Math.ceil(s.health)}, hunger ${Math.ceil(s.hunger)}, ` +
    `wood ${s.inv.wood}, stone ${s.inv.stone}, berries ${s.inv.food}, ` +
    `fibre ${s.inv.fiber}, ` +
    (near === 0 ? 'no wolves near' : `${near} ${near === 1 ? 'wolf' : 'wolves'} near`);
}

function startGame() {
  audio.unlock();
  audio.reset();
  world.reset();
  accumulator = 0;
  screen = SCREEN_PLAY;
  announce('WASD move, E swing, Q eat, 1 to 4 build, H status, M mute, P pause, F feed the fire.');
}

function endGame(won) {
  const s = state();
  screen = won ? SCREEN_WIN : SCREEN_OVER;
  if (s.score > best) {
    best = s.score;
    saveBest(best);
  }
  if (won) audio.win();
  announce(won
    ? `You survived! Score ${s.score}. Best ${best}.`
    : `You did not survive. Score ${s.score}. Best ${best}.`);
}

function handleEvents(events) {
  if (!events) return;
  if (events & EVENT_GATHER) audio.chop();
  if (events & EVENT_PICKUP) audio.pickup();
  if (events & EVENT_WOLF_HIT) audio.hit();
  if (events & EVENT_HURT) audio.hurt();
  if (events & EVENT_BUILD) audio.build();
  if (events & EVENT_GROWL) audio.growl();
  if (events & EVENT_DAY) audio.chime();
  if (events & EVENT_OVER) endGame(false);
  if (events & EVENT_WIN) endGame(true);
}

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_MUTE) {
    announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
  }
  if (screen === SCREEN_PAUSED) {
    if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
      screen = SCREEN_PLAY;
      announce('Resumed.');
    }
    return;
  }
  if (screen !== SCREEN_PLAY) {
    if (actions & (ACTION_CONFIRM | ACTION_CLICK)) {
      audio.click();
      startGame();
    }
    return;
  }
  if (actions & ACTION_STATUS) announce(statusLine());
  if (actions & ACTION_PAUSE) {
    screen = SCREEN_PAUSED;
    announce('Paused. Press Enter or Escape to resume.');
    return;
  }
  if (actions & (ACTION_SWING | ACTION_CLICK)) {
    audio.unlock();
    handleEvents(world.swing());
  }
  if (actions & ACTION_EAT) {
    if (world.eat()) audio.eat();
  }
  if (actions & ACTION_BUILD_1) handleEvents(world.tryBuild('campfire'));
  if (actions & ACTION_BUILD_2) handleEvents(world.tryBuild('shelter'));
  if (actions & ACTION_BUILD_3) handleEvents(world.tryBuild('trap'));
  if (actions & ACTION_BUILD_4) handleEvents(world.tryBuild('beacon'));
  if (actions & ACTION_FEED) {
    if (world.feedFire()) audio.feed();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(MAX_FRAME, (now - last) / 1000 || 0);
  last = now;
  handleActions();
  if (screen === SCREEN_PLAY) {
    accumulator += elapsed;
    const moveVec = input.move();
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS) {
      handleEvents(world.step(STEP, moveVec));
      accumulator -= STEP;
      steps += 1;
      if (screen !== SCREEN_PLAY) break;
    }
    if (steps >= MAX_STEPS) accumulator = 0;
    renderer.draw(state(), screen, best);
  } else if (now - lastMenuDraw >= 100) {
    // Menus are static: redraw at most ~10 fps.
    lastMenuDraw = now;
    renderer.draw(state(), screen, best);
  }
}

function runGame() {
  world = createWorld(createRandom(seed));
  renderer = createRenderer(canvas);
  input = createInput(canvas);
  audio = createAudio();
  best = loadBest();
  screen = SCREEN_TITLE;
  const say = (message, important) => {
    if (!important) {
      const now = Date.now();
      if (now - lastUnimportantSay < SAY_THROTTLE_MS) return;
      lastUnimportantSay = now;
    }
    announce(message);
  };
  // The callback lives on world.state (world.say calls it there).
  world.state.onSay = say;
  world.onSay = say;
  announce('Emberfall Vale. Press Enter or click to begin. WASD move, E swing, Q eat, 1 to 4 build, F feed the fire, H status, M mute, P pause.');
  last = performance.now();
  requestAnimationFrame(frame);
}

function runShot(name) {
  world = createWorld(createRandom(seed));
  renderer = createRenderer(canvas);
  best = loadBest();
  // Screenshot scenes never speak.
  world.state.onSay = () => {};
  world.onSay = () => {};
  const staged = stageShot(name, world) || {};
  const shotScreen = staged.screen || SCREEN_PLAY;
  requestAnimationFrame(() => {
    renderer.draw(state(), shotScreen, best);
    requestAnimationFrame(() => {
      renderer.draw(state(), shotScreen, best);
      window.__shotReady = true;
    });
  });
}

if (shot !== null) {
  runShot(shot);
} else {
  runGame();
}
