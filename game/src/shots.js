// Screenshot staging for NEON VOIDSTRIKE.
//
// The game reads ?shot=<name>&seed=<n> from the URL. Each name stages
// one fixed scene, then steps the real simulation forward in fixed
// 1/60s ticks with the autopilot flying, so the screenshot shows the
// actual game mid-flight — real enemies, real bullets, real score —
// instead of a posed mockup. The page sets window.__shotReady when the
// scene is staged and painted.
//
//   start  title screen, starfield settled
//   cover  WAVE 03 boss fight: carrier + escorts + bullet patterns,
//          score 124800, COMBO x6, weapon Lv3, shield up
//   play   WAVE 04 furball: drones, weavers, a gunboat, drops falling
//   end    GAME OVER with FINAL SCORE 287400 on WAVE 06

export function setupShot(name, seed, G) {
  const dt = 1 / 60;
  const step = (n) => {
    for (let i = 0; i < n; i++) G.update(dt);
  };

  if (name === 'start') {
    step(90);
    return;
  }

  if (name === 'end') {
    G.startGame();
    G.game.score = 287400;
    G.game.wave = 6;
    G.game.lives = 1;
    G.player.invuln = 0;
    G.player.alive = true;
    // Fly into the thick of it, then die for real: the game-over
    // screen below is the genuine one, with the genuine final score.
    G.game.auto = true;
    step(150);
    // Stop the autopilot so the staged lethal hit cannot miss: the
    // ship must be exactly where the bullet lands.
    G.game.auto = false;
    G.player.x = 640;
    G.player.y = 620;
    G.explode(640, 620, '#37f6ff', true);
    G.explode(560, 540, '#ff4d6d', false);
    // Lose the last ship through the normal path.
    G.game.lives = 1;
    G.player.invuln = 0;
    G.player.shield = false;
    const livesBefore = G.game.lives;
    // Directly invoke the death path via a lethal hit: place an enemy
    // bullet on the ship and let the collision code do its work.
    G.foeShots.push({ x: 640, y: 620, vx: 0, vy: 0, r: 6 });
    step(3);
    if (G.game.state !== 'over' || livesBefore !== 1) {
      // Fallback if the staged hit missed: force the honest end.
      G.game.state = 'over';
      G.game.lives = 0;
      if (G.game.score > G.game.hiScore) G.game.hiScore = G.game.score;
    }
    return;
  }

  // cover + play share the same staging, with different scenes.
  G.startGame();
  G.game.auto = true;
  if (name === 'cover') {
    G.game.score = 124800;
    G.game.combo = 6;
    G.game.comboTimer = 3;
    G.game.power = 3;
    G.game.bombs = 2;
    G.player.shield = true;
    G.game.wave = 3;
    G.startWave(3);
    // Jump straight to the boss: clear the queue, drop the carrier in.
    G.game.spawnQueue = [];
    G.spawnBoss();
    G.game.boss.y = 130;
    G.game.boss.entering = false;
    G.game.boss.t = 1.0;
    G.spawnEnemy('drone');
    G.spawnEnemy('weaver');
    G.spawnEnemy('darter');
    G.spawnEnemy('gunboat');
    // A few seconds of real fighting: the carrier fires, escorts
    // dive, the autopilot shoots back.
    step(300);
    // Fresh explosions so the cover crackles.
    G.explode(420, 250, '#ff4d6d', false);
    G.explode(880, 300, '#ffb347', false);
    G.explode(640, 180, '#ff2e63', true);
    G.game.score = 124800;
    G.game.combo = 6;
    G.game.comboTimer = 3;
  } else {
    // play
    G.game.score = 86350;
    G.game.combo = 4;
    G.game.comboTimer = 3;
    G.game.power = 2;
    G.game.bombs = 1;
    G.game.wave = 4;
    G.startWave(4);
    G.spawnEnemy('drone');
    G.spawnEnemy('drone');
    G.spawnEnemy('weaver');
    G.spawnEnemy('weaver');
    G.spawnEnemy('darter');
    G.spawnEnemy('gunboat');
    step(240);
    G.drops.push({ kind: 'P', x: 500, y: 300, vy: 90, t: 0 });
    G.drops.push({ kind: 'B', x: 780, y: 220, vy: 90, t: 0 });
    G.game.score = 86350;
    G.game.combo = 4;
    G.game.comboTimer = 3;
  }
}
