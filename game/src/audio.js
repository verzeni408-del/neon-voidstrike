// All sound is synthesized with WebAudio oscillators and filtered
// noise — no audio files, no network. The context is created lazily on
// the first user gesture, so browsers never block it at load.

export function makeAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let lastShot = 0;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, lowpass) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    shoot() {
      if (!ctx || muted) return;
      const now = performance.now();
      if (now - lastShot < 55) return; // keep the blip from turning into a buzz
      lastShot = now;
      tone(920, 0.07, 'square', 0.10, 420);
    },
    enemyShoot() {
      tone(300, 0.09, 'sawtooth', 0.05, 180);
    },
    explode(big) {
      noise(big ? 0.5 : 0.28, big ? 0.5 : 0.28, big ? 900 : 1600);
      tone(big ? 160 : 220, 0.3, 'sine', 0.25, 40);
    },
    hit() {
      noise(0.18, 0.4, 2400);
      tone(140, 0.25, 'sawtooth', 0.2, 50);
    },
    powerup() {
      tone(660, 0.09, 'triangle', 0.18);
      setTimeout(() => tone(880, 0.09, 'triangle', 0.18), 70);
      setTimeout(() => tone(1320, 0.14, 'triangle', 0.18), 140);
    },
    bomb() {
      noise(0.7, 0.5, 500);
      tone(90, 0.7, 'sine', 0.4, 28);
    },
    waveClear() {
      tone(523, 0.12, 'triangle', 0.18);
      setTimeout(() => tone(784, 0.18, 'triangle', 0.18), 110);
    },
    bossAlarm() {
      tone(196, 0.22, 'sawtooth', 0.16, 392);
      setTimeout(() => tone(196, 0.22, 'sawtooth', 0.16, 392), 260);
    },
  };
}
