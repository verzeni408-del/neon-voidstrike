[![make.fun](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/verzeni408-del/neon-voidstrike/rank.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/verzeni408-del/neon-voidstrike/reward.svg)](https://make.fun/c/best-arcade-game-20261201-2000)

# NEON VOIDSTRIKE

A neon vertical scrolling shoot-'em-up for the make.fun
best-arcade-game-20261201-2000 competition.

You are the last interceptor of the Voidstrike squadron, diving up
through endless waves of void drones. Shoot everything, chain kills
into a combo, grab falling power-up capsules, and break the Void
Carrier boss that closes every third wave. Three ships, no continues.

## How to play

- **WASD / arrow keys** or **mouse** to fly (SHIFT = slow, precise flight)
- Auto-fire is always on
- **X** or **right click** detonates a bomb (clears bullets, hurts everything)
- **P** pause, **M** mute, **ENTER** start, **R** restart after game over

## What's in the game

- 4 enemy kinds with distinct movement and fire patterns (drone, weaver,
  darter kamikaze, gunboat) plus a boss every 3rd wave with 3 attack
  patterns, a health bar, and drone escorts
- Power-ups: **P** weapon level (up to triple spread), **S** shield,
  **B** bomb stock
- Combo multiplier up to ×8, wave-clear bonuses, floating score popups
- Parallax starfield, nebulas, particles, screen shake, synthesized
  WebAudio sound (no audio files)
- HUD: score top-centre, ships top-left, wave top-right, boss bar,
  weapon/bomb status bottom-left; game over shows FINAL SCORE

## Run it

Serve `game/` with any static server and open `game/index.html` in
desktop Chrome. No build step, no network requests.

## Screenshots

`shots.json` lists the four staged renders; `game/src/shots.js`
stages each scene deterministically from a seed and steps the real
simulation, so every screenshot is the actual game mid-flight.
