// Emberfall Vale — single configuration module.
// Every tuning number, colour and label lives here so the simulation,
// the renderer and the tests all read the same values.

export const FIELD = { width: 1280, height: 720 };

export const STEP = 1 / 60;

export const DAY = { length: 90, nightStart: 60, winDay: 6 };

export const LAKE = { x: 990, y: 560, rx: 190, ry: 92 };

export const PLAYER = {
  radius: 16,
  speed: 190,
  swingRange: 84,
  swingCooldown: 0.45,
  invuln: 1.0,
  axeDamage: 15,
};

export const STATS = {
  maxHealth: 100,
  maxHunger: 100,
  hungerDrainDay: 0.45,
  hungerDrainNight: 0.7,
  starveDamage: 2.0,
  fireRegen: 1.6,
  fireRegenRange: 150,
  beaconRegenRange: 220,
  shelterRegen: 1.2,
  shelterRange: 70,
  berryHunger: 26,
  berryHealth: 6,
  lowThreshold: 25,
};

export const NODES = {
  tree: { hits: 3, yield: 2, radius: 26 },
  rock: { hits: 4, yield: 2, radius: 24 },
  bush: { hits: 2, yield: 3, radius: 20 },
  grass: { hits: 1, yield: 2, radius: 14 },
};

export const BUILD = {
  campfire: { cost: { wood: 3, stone: 2 }, label: 'Campfire', key: '1' },
  shelter: { cost: { wood: 6, fiber: 4 }, label: 'Shelter', key: '2' },
  trap: { cost: { wood: 2, stone: 1 }, label: 'Spike trap', key: '3' },
  beacon: { cost: { wood: 10, stone: 5 }, label: 'Signal beacon', key: '4' },
};

export const TRAP_DAMAGE = 30;

export const FIRE = {
  campfire: { fleeRange: 170, regenRange: 150 },
  beacon: { fleeRange: 260, regenRange: 220 },
};

export const WOLF = {
  radius: 18,
  health: 30,
  speed: 132,
  nightSpeed: 148,
  damage: 12,
  attackCooldown: 1.1,
  biteRange: 34,
};

export const PALETTE = {
  treeTrunk: '#6b4a2f',
  treeLeaf: '#2f6b33',
  treeLeaf2: '#3f8a3d',
  rock: '#8d8d96',
  rockDark: '#6e6e78',
  berry: '#c94f6d',
  player: '#e8b64c',
  playerCloak: '#3f6fb5',
  wolf: '#3a3f4a',
  wolfEye: '#ffcf4d',
  wolfRim: '#c9d2e8',
  fire: '#ff9a3c',
  fireCore: '#ffd94d',
  hudPanel: 'rgba(16, 22, 18, 0.78)',
  hudText: '#f2f0e4',
  hudMuted: '#b9c2a8',
  health: '#e5534b',
  hunger: '#f2a93b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'emberfall-vale.best';

export const FUEL = {
  campfireFuel: 45,
  beaconFuel: 90,
  feedSeconds: 20,
  feedRange: 120,
  feedWood: 1,
  fuelCap: 90,
};
