// NEON VOIDSTRIKE — a vertical scrolling shoot-'em-up.
// You are the last interceptor of the Voidstrike squadron, diving up
// through endless waves of void drones. Shoot everything, grab
// power-ups, chain kills into a combo, and break the carrier boss
// that closes every third wave. Three ships. No continues.
//
// Controls: WASD / arrows to fly, mouse steers too, SHIFT flies slow
// and precise, X (or right click) detonates a bomb, P pauses, M mutes,
// ENTER starts, R restarts after game over.

import { VIEW, PLAYER, BULLET, SCORE, WAVES, DROPS, COLOURS } from './config.js';
import { makeRng, weighted, range, pick } from './rng.js';
import { makeAudio } from './audio.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || '7') >>> 0 || 7;

const audio = makeAudio();
const rng = makeRng(seed);

// ---------------------------------------------------------------- state

const game = {
  state: 'title', // title | play | over
  paused: false,
  time: 0,
  score: 0,
  hiScore: 0,
  combo: 0,
  comboTimer: 0,
  wave: 1,
  lives: PLAYER.startLives,
  power: 1,
  bombs: 1,
  shake: 0,
  banner: '',
  bannerTimer: 0,
  spawnQueue: [],
  spawnTimer: 0,
  boss: null,
  bossSpawned: false,
  waveActive: false,
  auto: false, // autopilot drives the ship during screenshot runs
};

const player = {
  x: VIEW.width / 2,
  y: VIEW.height - 110,
  vx: 0,
  vy: 0,
  fireTimer: 0,
  invuln: 0,
  shield: false,
  alive: true,
  tilt: 0,
};

const bullets = [];
const foeShots = [];
const enemies = [];
const particles = [];
const popups = [];
const drops = [];
const stars = [];

// Three parallax star layers, seeded so the title screen is stable.
for (let layer = 0; layer < 3; layer++) {
  for (let i = 0; i < 46; i++) {
    stars.push({
      x: rng() * VIEW.width,
      y: rng() * VIEW.height,
      z: layer,
      speed: 26 + layer * 42,
      size: 0.7 + layer * 0.7,
      tw: rng() * Math.PI * 2,
    });
  }
}

// Nebula blobs: soft radial gradients pre-drawn once to offscreen
// canvases, then stamped cheaply every frame.
const nebulas = [];
for (let i = 0; i < 5; i++) {
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 420;
  const g = c.getContext('2d');
  const hue = pick(rng, ['#1b2a6b', '#4b1b6b', '#0b4b5e', '#5e0b3d']);
  const grad = g.createRadialGradient(210, 210, 10, 210, 210, 210);
  grad.addColorStop(0, hue);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 420, 420);
  nebulas.push({
    img: c,
    x: rng() * VIEW.width,
    y: rng() * VIEW.height,
    speed: 9 + rng() * 12,
    size: 380 + rng() * 260,
  });
}

// ---------------------------------------------------------------- input

const keys = new Set();
let mouse = { x: VIEW.width / 2, y: VIEW.height - 110, active: false };

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  audio.unlock();
  if (e.repeat) return;
  keys.add(e.key.toLowerCase());
  if (e.key === 'Enter' && game.state !== 'play') startGame();
  if (e.key.toLowerCase() === 'r' && game.state === 'over') startGame();
  if (e.key.toLowerCase() === 'p' && game.state === 'play') game.paused = !game.paused;
  if (e.key.toLowerCase() === 'm') audio.toggleMute();
  if ((e.key.toLowerCase() === 'x' || e.key === ' ') && game.state === 'play') detonateBomb();
});

addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - r.left) / r.width) * VIEW.width;
  mouse.y = ((e.clientY - r.top) / r.height) * VIEW.height;
  mouse.active = true;
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.button === 2 && game.state === 'play') detonateBomb();
  else if (game.state === 'title' || game.state === 'over') startGame();
  else mouse.active = true;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------------------------------------------------------------- helpers

function addPopup(x, y, text, colour) {
  popups.push({ x, y, text, colour: colour || '#cfe9ff', life: 0.9, max: 0.9 });
}

function burst(x, y, colour, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const v = range(rng, speed * 0.3, speed);
    particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: range(rng, 0.35, 0.8),
      max: 0.8,
      size: range(rng, 1.5, 4.5),
      colour,
    });
  }
}

function explode(x, y, colour, big) {
  burst(x, y, colour, big ? 42 : 22, big ? 340 : 240);
  burst(x, y, '#ffffff', big ? 12 : 6, 160);
  audio.explode(big);
  if (big) game.shake = Math.max(game.shake, 9);
}

function award(x, y, base) {
  const mult = Math.max(1, game.combo);
  const pts = base * mult;
  game.score += pts;
  addPopup(x, y, `+${pts}`, mult >= 4 ? '#ffe14d' : '#cfe9ff');
}

function setBanner(text, seconds) {
  game.banner = text;
  game.bannerTimer = seconds;
}

// ---------------------------------------------------------------- waves

function buildWave(n) {
  const queue = [];
  let budget = WAVES.baseBudget + n * WAVES.budgetPerWave;
  const kinds = [
    [5, 'drone'],
    [3, 'weaver'],
    [2, 'darter'],
    [1, 'gunboat'],
  ];
  while (budget > 0) {
    const kind = weighted(rng, kinds);
    const cost = kind === 'gunboat' ? 4 : kind === 'darter' ? 2 : 1;
    if (cost > budget && queue.length > 0) break;
    queue.push(kind);
    budget -= cost;
  }
  // Shuffle lightly so formations feel mixed, not sorted.
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return queue;
}

function startWave(n) {
  game.wave = n;
  game.spawnQueue = buildWave(n);
  game.spawnTimer = 0.8;
  game.waveActive = true;
  game.bossSpawned = false;
  game.boss = null;
  setBanner(`WAVE ${n}`, 1.6);
  if (n % WAVES.bossEvery === 0) {
    setTimeout(() => {}, 0);
    audio.bossAlarm();
  }
}

function spawnEnemy(kind) {
  const x = range(rng, 60, VIEW.width - 60);
  const base = { kind, x, y: -40, t: 0, fireTimer: range(rng, 0.8, 2.2), hp: 1, r: 16, score: SCORE.drone, seed: rng() * Math.PI * 2 };
  if (kind === 'drone') Object.assign(base, { hp: 1, r: 15, score: SCORE.drone, vy: 130 });
  if (kind === 'weaver') Object.assign(base, { hp: 2, r: 15, score: SCORE.weaver, vy: 105 });
  if (kind === 'darter') Object.assign(base, { hp: 2, r: 14, score: SCORE.darter, vy: 70, phase: 'enter' });
  if (kind === 'gunboat') Object.assign(base, { hp: 7, r: 24, score: SCORE.gunboat, vy: 62 });
  enemies.push(base);
}

function spawnBoss() {
  const boss = {
    kind: 'boss', x: VIEW.width / 2, y: -90, t: 0,
    fireTimer: 1.2, hp: 90 + game.wave * 12, maxHp: 90 + game.wave * 12,
    r: 58, score: SCORE.boss, seed: 0, entering: true, strafeDir: 1,
  };
  enemies.push(boss);
  game.boss = boss;
  game.bossSpawned = true;
  setBanner('⚠ VOID CARRIER ⚠', 2.0);
  audio.bossAlarm();
}

function maybeDrop(x, y) {
  if (rng() > DROPS.chance) return;
  const kind = weighted(rng, [
    [DROPS.power, 'P'],
    [DROPS.shield, 'S'],
    [DROPS.bomb, 'B'],
  ]);
  drops.push({ kind, x, y, vy: 90, t: 0 });
}

function killEnemy(e, index) {
  enemies.splice(index, 1);
  explode(e.x, e.y, COLOURS[e.kind] || '#ff5fa2', e.kind === 'boss');
  award(e.x, e.y, e.score);
  game.combo = Math.min(SCORE.maxCombo, game.combo + 1);
  game.comboTimer = 3;
  if (e.kind === 'boss') {
    game.score += SCORE.waveClear;
    addPopup(VIEW.width / 2, 260, `BOSS DOWN  +${SCORE.waveClear}`, '#ffe14d');
    game.bombs = Math.min(PLAYER.maxBombs, game.bombs + 1);
  }
  maybeDrop(e.x, e.y);
}

function detonateBomb() {
  if (game.state !== 'play' || game.paused || game.bombs <= 0 || !player.alive) return;
  game.bombs--;
  audio.bomb();
  game.shake = 14;
  burst(player.x, player.y, '#ffe14d', 60, 500);
  foeShots.length = 0;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.kind === 'boss') {
      e.hp -= 25;
      if (e.hp <= 0) killEnemy(e, i);
    } else {
      killEnemy(e, i);
    }
  }
}

// ---------------------------------------------------------------- flow

function startGame() {
  Object.assign(game, {
    state: 'play', paused: false, time: 0, score: 0, combo: 0,
    comboTimer: 0, wave: 1, lives: PLAYER.startLives, power: 1, bombs: 1,
    shake: 0, boss: null, bossSpawned: false, waveActive: false,
  });
  Object.assign(player, {
    x: VIEW.width / 2, y: VIEW.height - 110, vx: 0, vy: 0,
    fireTimer: 0, invuln: 2, shield: false, alive: true,
  });
  bullets.length = 0;
  foeShots.length = 0;
  enemies.length = 0;
  particles.length = 0;
  popups.length = 0;
  drops.length = 0;
  startWave(1);
}

function loseLife() {
  explode(player.x, player.y, COLOURS.player, true);
  audio.hit();
  game.lives--;
  game.combo = 0;
  game.power = Math.max(1, game.power - 1);
  player.alive = false;
  game.shake = 12;
  if (game.lives <= 0) {
    game.state = 'over';
    if (game.score > game.hiScore) game.hiScore = game.score;
  } else {
    player.x = VIEW.width / 2;
    player.y = VIEW.height - 110;
    player.invuln = PLAYER.respawnInvuln;
    player.alive = true;
    player.shield = false;
  }
}

function damagePlayer() {
  if (!player.alive || player.invuln > 0) return;
  if (player.shield) {
    player.shield = false;
    player.invuln = 1.2;
    burst(player.x, player.y, COLOURS.shield, 26, 300);
    audio.hit();
    return;
  }
  loseLife();
}

// ---------------------------------------------------------------- update

function firePlayer() {
  const n = player.power;
  const spread = [-0.16, 0, 0.16];
  const shots = n === 1 ? [0] : n === 2 ? [-0.07, 0.07] : spread;
  for (const a of shots) {
    bullets.push({
      x: player.x + a * 90,
      y: player.y - 18,
      vx: Math.sin(a) * BULLET.playerSpeed,
      vy: -Math.cos(a) * BULLET.playerSpeed,
      r: BULLET.playerRadius,
    });
  }
  audio.shoot();
}

function foeFire(e, aimed, count, spreadArc) {
  for (let i = 0; i < count; i++) {
    // Direction is measured from straight-down: (sin a, cos a).
    // Aimed shots point at the player; unaimed shots fall straight down.
    const base = aimed
      ? Math.atan2(player.x - e.x, player.y - e.y)
      : 0;
    const a = base + (count > 1 ? (i - (count - 1) / 2) * spreadArc : 0);
    foeShots.push({
      x: e.x,
      y: e.y + e.r * 0.6,
      vx: Math.sin(a) * BULLET.enemySpeed,
      vy: Math.cos(a) * BULLET.enemySpeed,
      r: BULLET.enemyRadius,
    });
  }
  audio.enemyShoot();
}

function updatePlayer(dt) {
  if (!player.alive) return;
  let dx = 0;
  let dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
  if (keys.has('arrowright') || keys.has('d')) dx += 1;
  if (keys.has('arrowup') || keys.has('w')) dy -= 1;
  if (keys.has('arrowdown') || keys.has('s')) dy += 1;
  const speed = keys.has('shift') ? PLAYER.focusSpeed : PLAYER.speed;

  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    player.x += (dx / len) * speed * dt;
    player.y += (dy / len) * speed * dt;
    mouse.active = false;
  } else if (mouse.active) {
    player.x += (mouse.x - player.x) * Math.min(1, dt * 14);
    player.y += (mouse.y - player.y) * Math.min(1, dt * 14);
  } else if (game.auto) {
    // Autopilot for screenshot runs: sweep side to side, stay low.
    player.x = VIEW.width / 2 + Math.sin(game.time * 1.1) * 340;
    player.y = VIEW.height - 130 + Math.sin(game.time * 2.3) * 36;
  }
  player.x = Math.max(24, Math.min(VIEW.width - 24, player.x));
  player.y = Math.max(120, Math.min(VIEW.height - 30, player.y));
  player.tilt += ((dx * 0.35 || (mouse.active ? (mouse.x - player.x) * 0.0012 : 0)) - player.tilt) * Math.min(1, dt * 10);
  if (player.invuln > 0) player.invuln -= dt;

  player.fireTimer -= dt;
  if (player.fireTimer <= 0) {
    firePlayer();
    player.fireTimer = PLAYER.fireInterval;
  }
}

function updateEnemies(dt) {
  // Spawn from the queue, then open the boss gate on boss waves.
  if (game.spawnQueue.length > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnEnemy(game.spawnQueue.shift());
      game.spawnTimer = WAVES.spawnGap * range(rng, 0.8, 1.25);
    }
  } else if (!game.bossSpawned && game.wave % WAVES.bossEvery === 0 && enemies.length === 0) {
    spawnBoss();
  } else if (!game.bossSpawned && game.spawnQueue.length === 0 && enemies.length === 0 && game.waveActive) {
    // Wave cleared: bonus, banner, next wave after a breath.
    game.waveActive = false;
    game.score += SCORE.waveClear;
    addPopup(VIEW.width / 2, 300, `WAVE ${game.wave} CLEAR  +${SCORE.waveClear}`, '#52ffa8');
    setBanner(`WAVE ${game.wave + 1} INCOMING`, 1.6);
    audio.waveClear();
    setTimeout(() => { if (game.state === 'play') startWave(game.wave + 1); }, 1600);
  }

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    e.t += dt;
    e.fireTimer -= dt;
    if (e.kind === 'drone') {
      e.y += e.vy * dt;
      e.x += Math.sin(e.t * 2.4 + e.seed) * 46 * dt;
      if (e.fireTimer <= 0 && e.y > 40 && e.y < 420) {
        foeFire(e, true, 1, 0);
        e.fireTimer = range(rng, 1.6, 2.8);
      }
    } else if (e.kind === 'weaver') {
      e.y += e.vy * dt;
      e.x += Math.sin(e.t * 5 + e.seed) * 210 * dt;
      if (e.fireTimer <= 0 && e.y > 40 && e.y < 380) {
        foeFire(e, false, 1, 0);
        e.fireTimer = range(rng, 1.4, 2.4);
      }
    } else if (e.kind === 'darter') {
      if (e.phase === 'enter') {
        e.y += e.vy * dt;
        if (e.y > 130) e.phase = 'aim';
      } else if (e.phase === 'aim') {
        e.t += dt;
        e.x += Math.sin(e.t * 8) * 30 * dt;
        if (e.t > 0.9) {
          e.phase = 'dive';
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          e.vx = Math.cos(a) * 430;
          e.vy = Math.sin(a) * 430;
        }
      } else {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }
    } else if (e.kind === 'gunboat') {
      e.y += e.vy * dt;
      if (e.y > 150) e.vy = 18;
      e.x += Math.sin(e.t * 1.2 + e.seed) * 30 * dt;
      if (e.fireTimer <= 0 && e.y > 30) {
        foeFire(e, true, 3, 0.22);
        e.fireTimer = range(rng, 2.0, 3.0);
      }
    } else if (e.kind === 'boss') {
      if (e.entering) {
        e.y += 90 * dt;
        if (e.y >= 130) e.entering = false;
      } else {
        e.x += e.strafeDir * 130 * dt;
        if (e.x < 150) e.strafeDir = 1;
        if (e.x > VIEW.width - 150) e.strafeDir = -1;
        e.y = 130 + Math.sin(e.t * 0.9) * 26;
        if (e.fireTimer <= 0) {
          const pattern = Math.floor(e.t / 2.4) % 3;
          if (pattern === 0) foeFire(e, true, 5, 0.18);
          else if (pattern === 1) foeFire(e, false, 8, 0.79);
          else foeFire(e, true, 3, 0.3);
          e.fireTimer = 1.5;
          if (rng() < 0.4) spawnEnemy('drone');
        }
      }
    }
    if (e.y > VIEW.height + 70 || e.x < -80 || e.x > VIEW.width + 80) {
      enemies.splice(i, 1);
    }
  }
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -20 || b.x < -20 || b.x > VIEW.width + 20) bullets.splice(i, 1);
  }
  for (let i = foeShots.length - 1; i >= 0; i--) {
    const s = foeShots[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.y > VIEW.height + 20 || s.x < -20 || s.x > VIEW.width + 20) foeShots.splice(i, 1);
  }
}

function collide() {
  // Player bullets vs enemies.
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    let spent = false;
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      const rr = b.r + e.r;
      if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 < rr * rr) {
        e.hp -= 1;
        burst(b.x, b.y, '#8ef6ff', 4, 140);
        bullets.splice(i, 1);
        spent = true;
        if (e.hp <= 0) killEnemy(e, j);
        break;
      }
    }
    if (spent) continue;
  }
  if (!player.alive || player.invuln > 0) return;
  // Enemy bullets vs player.
  for (let i = foeShots.length - 1; i >= 0; i--) {
    const s = foeShots[i];
    const rr = s.r + 10;
    if ((s.x - player.x) ** 2 + (s.y - player.y) ** 2 < rr * rr) {
      foeShots.splice(i, 1);
      damagePlayer();
      return;
    }
  }
  // Enemies vs player (ramming).
  for (let j = enemies.length - 1; j >= 0; j--) {
    const e = enemies[j];
    const rr = e.r + 12;
    if ((e.x - player.x) ** 2 + (e.y - player.y) ** 2 < rr * rr) {
      if (e.kind !== 'boss') killEnemy(e, j);
      damagePlayer();
      return;
    }
  }
  // Drops vs player.
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    const rr = 26;
    if ((d.x - player.x) ** 2 + (d.y - player.y) ** 2 < rr * rr) {
      if (d.kind === 'P') {
        game.power = Math.min(PLAYER.maxPower, game.power + 1);
        addPopup(player.x, player.y - 30, 'POWER UP!', COLOURS.powerup);
      } else if (d.kind === 'S') {
        player.shield = true;
        addPopup(player.x, player.y - 30, 'SHIELD!', COLOURS.shield);
      } else {
        game.bombs = Math.min(PLAYER.maxBombs, game.bombs + 1);
        addPopup(player.x, player.y - 30, 'BOMB +1', COLOURS.bomb);
      }
      audio.powerup();
      drops.splice(i, 1);
    }
  }
}

function update(dt) {
  game.time += dt;
  if (game.comboTimer > 0) {
    game.comboTimer -= dt;
    if (game.comboTimer <= 0) game.combo = 0;
  }
  if (game.bannerTimer > 0) game.bannerTimer -= dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 26);

  for (const s of stars) {
    s.y += s.speed * dt;
    s.tw += dt * 3;
    if (s.y > VIEW.height + 4) {
      s.y = -4;
      s.x = rng() * VIEW.width;
    }
  }
  for (const n of nebulas) {
    n.y += n.speed * dt;
    if (n.y - n.size / 2 > VIEW.height) {
      n.y = -n.size / 2;
      n.x = rng() * VIEW.width;
    }
  }
  if (game.state !== 'play' || game.paused) return;

  updatePlayer(dt);
  updateEnemies(dt);
  updateBullets(dt);
  collide();

  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.t += dt;
    d.y += d.vy * dt;
    d.x += Math.sin(d.t * 3) * 24 * dt;
    if (d.y > VIEW.height + 20) drops.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.98;
    p.vy *= 0.98;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.y -= 34 * dt;
    p.life -= dt;
    if (p.life <= 0) popups.splice(i, 1);
  }
}

// ---------------------------------------------------------------- render

function drawShip(x, y, tilt, scale, colour, glow) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.shadowColor = glow;
  ctx.shadowBlur = 16;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(13, 12);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 12);
  ctx.lineTo(-6, 7);
  ctx.lineTo(-13, 12);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -6, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  const colour = COLOURS[e.kind] || '#ff5fa2';
  ctx.shadowColor = colour;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 2;
  if (e.kind === 'drone') {
    ctx.rotate(Math.sin(e.t * 3 + e.seed) * 0.25);
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(13, -8);
    ctx.lineTo(0, -3);
    ctx.lineTo(-13, -8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 2, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 'weaver') {
    ctx.rotate(e.t * 4);
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 'darter') {
    ctx.rotate(Math.atan2(e.vy || 1, e.vx || 0) - Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(10, -10);
    ctx.lineTo(0, -4);
    ctx.lineTo(-10, -10);
    ctx.closePath();
    ctx.fill();
  } else if (e.kind === 'gunboat') {
    ctx.fillRect(-22, -12, 44, 24);
    ctx.fillStyle = '#1a0b12';
    ctx.fillRect(-16, -6, 32, 12);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(-12, 0, 4, 0, Math.PI * 2);
    ctx.arc(12, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-3, 8, 6, 10);
  } else if (e.kind === 'boss') {
    ctx.scale(1, 0.82);
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(56, 18);
    ctx.lineTo(44, -34);
    ctx.lineTo(0, -48);
    ctx.lineTo(-44, -34);
    ctx.lineTo(-56, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#12060d';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff2e63';
    ctx.beginPath();
    ctx.arc(0, 0, 14 + Math.sin(e.t * 6) * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHud() {
  // Top bar.
  ctx.fillStyle = 'rgba(3, 2, 16, 0.72)';
  ctx.fillRect(0, 0, VIEW.width, 64);
  ctx.fillStyle = '#2de2ff';
  ctx.fillRect(0, 64, VIEW.width, 2);

  // Lives, top-left.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#8ef6ff';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SHIPS', 20, 20);
  for (let i = 0; i < Math.max(0, game.lives); i++) {
    drawShip(92 + i * 30, 20, 0, 0.85, COLOURS.player, COLOURS.player);
  }

  // Score, top-centre.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = '#2de2ff';
  ctx.shadowBlur = 12;
  ctx.fillText(String(game.score).padStart(7, '0'), VIEW.width / 2, 26);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`HI  ${String(Math.max(game.hiScore, game.score)).padStart(7, '0')}`, VIEW.width / 2, 50);
  if (game.combo >= 2) {
    ctx.fillStyle = '#ffe14d';
    ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`COMBO ×${game.combo}`, VIEW.width / 2 + 250, 26);
  }

  // Wave, top-right.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff9ecf';
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`WAVE ${String(game.wave).padStart(2, '0')}`, VIEW.width - 20, 26);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('VOIDSTRIKE', VIEW.width - 20, 50);

  // Weapon + bombs, bottom-left.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#52ffa8';
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`WEAPON Lv${game.power}`, 20, VIEW.height - 44);
  ctx.fillStyle = COLOURS.bomb;
  ctx.fillText(`BOMB ×${game.bombs}  [X]`, 20, VIEW.height - 22);
  if (audio.muted) {
    ctx.fillStyle = '#8899bb';
    ctx.fillText('MUTED', 20, VIEW.height - 66);
  }

  // Boss health bar.
  if (game.boss && game.boss.hp > 0) {
    const w = 420;
    const x = (VIEW.width - w) / 2;
    const y = 76;
    ctx.fillStyle = 'rgba(255,46,99,0.25)';
    ctx.fillRect(x, y, w, 12);
    ctx.fillStyle = '#ff2e63';
    ctx.fillRect(x, y, w * Math.max(0, game.boss.hp / game.boss.maxHp), 12);
    ctx.strokeStyle = '#ff8fb0';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, 12);
    ctx.fillStyle = '#ffd7e4';
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VOID CARRIER', VIEW.width / 2, y + 26);
  }
}

function drawBanner() {
  if (game.bannerTimer <= 0) return;
  const a = Math.min(1, game.bannerTimer / 0.4);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 52px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = '#ff2e63';
  ctx.shadowBlur = 26;
  ctx.fillText(game.banner, VIEW.width / 2, 330);
  ctx.restore();
}

function render() {
  ctx.save();
  if (game.shake > 0.3) {
    ctx.translate((rng() - 0.5) * game.shake, (rng() - 0.5) * game.shake);
  }
  // Deep space.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  bg.addColorStop(0, '#070218');
  bg.addColorStop(0.55, '#0a0430');
  bg.addColorStop(1, '#12041f');
  ctx.fillStyle = bg;
  ctx.fillRect(-20, -20, VIEW.width + 40, VIEW.height + 40);

  for (const n of nebulas) {
    ctx.globalAlpha = 0.55;
    ctx.drawImage(n.img, n.x - n.size / 2, n.y - n.size / 2, n.size, n.size);
  }
  ctx.globalAlpha = 1;
  for (const s of stars) {
    ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(s.tw));
    ctx.fillStyle = s.z === 2 ? '#cfe9ff' : '#7fa8d8';
    ctx.fillRect(s.x, s.y, s.size, s.size * 2.4);
  }
  ctx.globalAlpha = 1;

  // Drops.
  for (const d of drops) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.shadowBlur = 12;
    const colour = d.kind === 'P' ? COLOURS.powerup : d.kind === 'S' ? COLOURS.shield : COLOURS.bomb;
    ctx.shadowColor = colour;
    ctx.fillStyle = 'rgba(4, 10, 24, 0.9)';
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = colour;
    ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.kind, 0, 1);
    ctx.restore();
  }

  // Enemies.
  for (const e of enemies) drawEnemy(e);

  // Player bullets.
  ctx.shadowColor = COLOURS.playerBullet;
  ctx.shadowBlur = 10;
  ctx.fillStyle = COLOURS.playerBullet;
  for (const b of bullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // Enemy bullets.
  ctx.shadowColor = COLOURS.enemyBullet;
  ctx.shadowBlur = 12;
  ctx.fillStyle = COLOURS.enemyBullet;
  for (const s of foeShots) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd7ea';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLOURS.enemyBullet;
  }
  ctx.shadowBlur = 0;

  // Player ship.
  if (player.alive && game.state !== 'title') {
    const blink = player.invuln > 0 && Math.floor(game.time * 12) % 2 === 0;
    if (!blink) {
      // Engine flame.
      ctx.save();
      ctx.translate(player.x, player.y + 16);
      ctx.fillStyle = '#ff9a3d';
      ctx.shadowColor = '#ff7a00';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(0, 14 + Math.sin(game.time * 40) * 5);
      ctx.lineTo(5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      drawShip(player.x, player.y, player.tilt, 1, COLOURS.player, COLOURS.player);
      if (player.shield) {
        ctx.save();
        ctx.strokeStyle = COLOURS.shield;
        ctx.globalAlpha = 0.7 + 0.3 * Math.sin(game.time * 6);
        ctx.lineWidth = 2;
        ctx.shadowColor = COLOURS.shield;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(player.x, player.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Particles.
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating score popups.
  ctx.textAlign = 'center';
  ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
  for (const p of popups) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.colour;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;

  if (game.state === 'play') drawHud();
  drawBanner();

  if (game.state === 'title') drawTitle();
  if (game.state === 'over') drawGameOver();
  if (game.paused && game.state === 'play') {
    ctx.fillStyle = 'rgba(2, 2, 12, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '800 54px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
    ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText('Press P to resume', VIEW.width / 2, VIEW.height / 2 + 44);
  }
  ctx.restore();
}

function drawTitle() {
  ctx.fillStyle = 'rgba(3, 2, 16, 0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#37f6ff';
  ctx.font = '800 84px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = '#37f6ff';
  ctx.shadowBlur = 30;
  ctx.fillText('NEON', VIEW.width / 2, 250);
  ctx.fillStyle = '#ff2e63';
  ctx.shadowColor = '#ff2e63';
  ctx.fillText('VOIDSTRIKE', VIEW.width / 2, 340);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe14d';
  ctx.font = '700 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('— VERTICAL ARCADE SHOOT-’EM-UP —', VIEW.width / 2, 388);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', VIEW.width / 2, 470);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('WASD / ARROWS or MOUSE to fly  ·  auto-fire is ON  ·  SHIFT = precise flight', VIEW.width / 2, 540);
  ctx.fillText('X or RIGHT CLICK = bomb  ·  chain kills for COMBO ×8  ·  boss every 3rd wave', VIEW.width / 2, 570);
  ctx.fillText('P power-up   S shield   B bomb — grab the falling capsules', VIEW.width / 2, 600);
  if (game.hiScore > 0) {
    ctx.fillStyle = '#ffe14d';
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`HI-SCORE  ${String(game.hiScore).padStart(7, '0')}`, VIEW.width / 2, 660);
  }
  ctx.fillStyle = 'rgba(160, 220, 255, 0.6)';
  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('3 SHIPS  ·  NO CONTINUES  ·  HOW FAR CAN YOU FLY?', VIEW.width / 2, 730);
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(8, 1, 10, 0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff2e63';
  ctx.font = '800 72px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = '#ff2e63';
  ctx.shadowBlur = 28;
  ctx.fillText('GAME OVER', VIEW.width / 2, 300);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', VIEW.width / 2, 380);
  ctx.fillStyle = '#ffe14d';
  ctx.font = '800 64px "Segoe UI", system-ui, sans-serif';
  ctx.shadowColor = '#ffe14d';
  ctx.shadowBlur = 18;
  ctx.fillText(String(game.score).padStart(7, '0'), VIEW.width / 2, 460);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`WAVE REACHED ${game.wave}   ·   HI-SCORE ${String(game.hiScore).padStart(7, '0')}`, VIEW.width / 2, 520);
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', VIEW.width / 2, 600);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// Screenshot runs (?shot=...) set the scene deterministically, then the
// normal loop paints it. See shots.js for the four staged scenes.
if (params.get('shot')) {
  setupShot(params.get('shot'), seed, {
    game, player, startGame, startWave, spawnBoss, spawnEnemy,
    explode, award, setBanner, update, render, bullets, foeShots,
    enemies, drops, particles,
  });
  window.__shotReady = true;
}

// Debug hook for the screenshot script: pop a fresh explosion right
// before the shutter, so the still catches the burst at full bloom.
window.__burst = (x, y, colour, big) => explode(x, y, colour, big);

requestAnimationFrame(frame);
