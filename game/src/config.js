// NEON VOIDSTRIKE — tuning numbers in one place, so the feel of the
// game (speeds, spawn rates, score values) can be adjusted without
// hunting through the logic. Everything here is plain data.

export const VIEW = { width: 1280, height: 800 };

export const PLAYER = {
  radius: 14,
  speed: 430,
  focusSpeed: 210,
  fireInterval: 0.115,
  startLives: 3,
  respawnInvuln: 2.5,
  maxPower: 3,
  maxBombs: 3,
};

export const BULLET = {
  playerSpeed: 820,
  enemySpeed: 250,
  playerRadius: 4,
  enemyRadius: 6,
};

// Points per enemy kind, plus the combo multiplier they feed.
export const SCORE = {
  drone: 100,
  weaver: 150,
  darter: 200,
  gunboat: 300,
  boss: 5000,
  waveClear: 1000,
  maxCombo: 8,
};

// How a wave is built: each wave spends a budget on enemy kinds; the
// budget grows with the wave number, and every third wave ends in a boss.
export const WAVES = {
  baseBudget: 14,
  budgetPerWave: 6,
  spawnGap: 0.55,
  bossEvery: 3,
};

// Drop chances rolled when an enemy dies (they must add to <= 1).
export const DROPS = {
  chance: 0.14,
  power: 0.45,
  shield: 0.25,
  bomb: 0.30,
};

export const COLOURS = {
  player: '#37f6ff',
  playerBullet: '#8ef6ff',
  enemyBullet: '#ff5fa2',
  drone: '#ff4d6d',
  weaver: '#ffb347',
  darter: '#c26bff',
  gunboat: '#ff7a59',
  boss: '#ff2e63',
  powerup: '#52ffa8',
  shield: '#4dc9ff',
  bomb: '#ffe14d',
};
