// Sound and music, all synthesised with WebAudio. No audio files.
// `offline`: an OfflineAudioContext to render into (scripts/measure-audio.mjs uses it to check loudness).
export function createAudio(offline) {
  const MUSIC = 0.95; // music bus level between kicks
  let ctx = null, musicVol, master, musicBus, sfxBus, noise, timer = null;
  let music = null, step = 0, bar = 0, nextTime = 0;
  let combo = 0, lastPip = 0;
  const saved = JSON.parse(localStorage.getItem('gobz:vol') || '{}');
  const api = { intensity: 0, muted: localStorage.getItem('gobz:mute') === '1', vol: { music: 0.7, sfx: 0.8, ...saved }, stats: { notes: 0, sfx: 0 } };

  const mtof = m => 440 * 2 ** ((m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !offline) return;
    ctx = offline || new AC();
    // sfx and music each have a volume; a limiter on the end keeps a busy screen from clipping
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.12;
    master = ctx.createGain(); master.gain.value = api.muted ? 0 : 0.8; master.connect(limit); limit.connect(ctx.destination);
    musicVol = ctx.createGain(); musicVol.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = MUSIC; musicBus.connect(musicVol);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    applyVolume();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // squared, so half way on the setting sounds about half as loud
  function applyVolume() { if (!ctx) return; musicVol.gain.value = api.vol.music ** 2; sfxBus.gain.value = 1.7 * api.vol.sfx ** 2; }
  api.setVolume = (kind, v) => { api.vol[kind] = v; localStorage.setItem('gobz:vol', JSON.stringify(api.vol)); applyVolume(); };

  // one note: oscillator with a quick attack and exponential decay, optional pitch slide
  function tone(bus, type, f, t, dur, vol, slideTo) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(bus, t, dur, vol, freq = 6000, type = 'highpass', sweepTo) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.02);
  }

  const PIP = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 24, 24]; // a pip streak climbs a pentatonic scale
  const SFX = {
    pip(t) {
      const now = ctx.currentTime;
      combo = now - lastPip < 0.35 ? Math.min(combo + 1, 12) : 0;
      lastPip = now;
      tone(sfxBus, 'square', 520 * 2 ** (PIP[combo] / 12), t, 0.07, 0.24);
    },
    dash(t) { hiss(sfxBus, t, 0.25, 0.5, 600, 'bandpass', 3000); tone(sfxBus, 'triangle', 200, t, 0.2, 0.3, 700); },
    retract(t) { tone(sfxBus, 'triangle', 900, t, 0.12, 0.25, 200); },
    bounce(t) { tone(sfxBus, 'sine', 160, t, 0.18, 0.5, 620); },
    phase(t) { tone(sfxBus, 'sine', 900, t, 0.3, 0.25, 300); tone(sfxBus, 'sine', 1350, t + 0.03, 0.3, 0.15, 450); },
    snap(t) { hiss(sfxBus, t, 0.08, 0.5, 2500, 'bandpass', 900); tone(sfxBus, 'square', 420, t, 0.07, 0.25, 140); },
    regrow(t) { tone(sfxBus, 'triangle', 500, t, 0.09, 0.3, 1100); },
    spit(t) { tone(sfxBus, 'square', 620, t, 0.12, 0.2, 200); },
    clang(t) { tone(sfxBus, 'square', 1250, t, 0.09, 0.16, 1100); tone(sfxBus, 'triangle', 2100, t, 0.14, 0.12); },
    drop(t) { tone(sfxBus, 'square', 180, t, 0.07, 0.22, 90); tone(sfxBus, 'square', 700, t + 0.05, 0.04, 0.12); },
    swipe(t) { hiss(sfxBus, t, 0.16, 0.55, 1200, 'bandpass', 5200); tone(sfxBus, 'triangle', 1500, t, 0.1, 0.12, 700); },
    jump(t) { tone(sfxBus, 'triangle', 260, t, 0.22, 0.4, 820); },
    hit(t) { tone(sfxBus, 'sawtooth', 220, t, 0.3, 0.5, 50); hiss(sfxBus, t, 0.15, 0.4, 1500, 'lowpass'); },
    kill(t) { tone(sfxBus, 'square', 300, t, 0.12, 0.35, 900); hiss(sfxBus, t, 0.1, 0.3); },
    boss(t) { [0, -1, 0, -1].forEach((n, i) => tone(sfxBus, 'sawtooth', mtof(38 + n), t + i * 0.16, 0.22, 0.5)); hiss(sfxBus, t, 0.8, 0.3, 200, 'lowpass', 1200); },
    warn(t) { [0, 0.14, 0.28].forEach(d => tone(sfxBus, 'square', 880, t + d, 0.08, 0.25)); },
    spray(t) { hiss(sfxBus, t, 0.18, 0.4, 3000, 'bandpass', 800); tone(sfxBus, 'square', 500, t, 0.15, 0.25, 180); },
    win(t) { [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => tone(sfxBus, 'triangle', mtof(72 + n), t + i * 0.09, 0.25, 0.28)); },
    boom(t) { hiss(sfxBus, t, 0.45, 0.6, 900, 'lowpass', 80); tone(sfxBus, 'sine', 110, t, 0.4, 0.6, 35); },
    levelup(t) { [0, 4, 7, 12, 16].forEach((n, i) => tone(sfxBus, 'square', mtof(72 + n), t + i * 0.07, 0.18, 0.22)); },
    pick(t) { tone(sfxBus, 'square', 660, t, 0.06, 0.3); tone(sfxBus, 'square', 990, t + 0.06, 0.1, 0.3); },
    pickup(t) { [0, 7, 12].forEach((n, i) => tone(sfxBus, 'triangle', mtof(76 + n), t + i * 0.06, 0.15, 0.35)); },
    over(t) { [0, -3, -5, -8, -12].forEach((n, i) => tone(sfxBus, 'sawtooth', mtof(60 + n), t + i * 0.16, 0.3, 0.35, mtof(60 + n) * 0.9)); },
  };
  api.sfx = name => {
    if (!ctx || api.muted || !SFX[name]) return;
    api.stats.sfx++;
    SFX[name](ctx.currentTime + 0.005);
  };

  // --- music: 16-step bar, bass + arp + kick + hat, tempo/scale/wave from the biome ---
  const ARP = [0, 2, 4, 2, 7, 4, 2, 4, 0, 2, 4, 7, 9, 7, 4, 2];
  const note = (m, deg) => m.root + m.scale[((deg % m.scale.length) + m.scale.length) % m.scale.length] + 12 * Math.floor(deg / m.scale.length);

  // `mix` in data/biomes.json tunes each biome by layer; `gain` levels the biomes against each other.
  function playStep(t) {
    const m = music, x = { gain: 1, bass: 1, arp: 1, pad: 1, hat: 1, swing: 0, ...m.mix }, chord = m.prog[bar % m.prog.length], beat = 60 / m.bpm;
    const G = x.gain; if (step % 2) t += x.swing * beat / 4; // swing: late off-beats
    if (step % 4 === 0) { // kick, with the whole mix ducking on it (trance pump)
      tone(musicBus, 'sine', 120, t, 0.18, 0.9 * G, 40);
      musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(MUSIC * 0.5, t); musicBus.gain.linearRampToValueAtTime(MUSIC, t + beat * 0.8);
    }
    if (step === 0 && api.intensity >= 1) [0, 2, 4].forEach(d => tone(musicBus, 'triangle', mtof(note(m, chord + d)), t, beat * 4, 0.16 * x.pad * G)); // pad
    if (api.intensity >= 2 && step % 4 === 2) hiss(musicBus, t, 0.12, 0.2 * x.hat * G, 5000);  // open hat
    if (api.intensity >= 3 && step % 4 === 1) tone(musicBus, 'square', mtof(note(m, chord + ARP[(step * 3) % 16]) + 24), t, 0.1, 0.07 * x.arp * G); // sparkle
    if (api.boss && step % 2 === 0) tone(musicBus, 'sawtooth', mtof(note(m, chord) - 12 + (step % 8 === 6 ? 1 : 0)), t, beat / 3, 0.3 * G); // boss: growling eighths
    if (step % 4 === 2) hiss(musicBus, t, 0.05, 0.16 * x.hat * G);                               // hat
    if (step % 8 === 0 || step % 8 === 3 || step % 8 === 6) tone(musicBus, 'triangle', mtof(note(m, chord) - 12), t, 0.22, 0.6 * x.bass * G); // bass
    const deg = chord + ARP[(step + (bar % 2) * 3) % 16], rest = bar % 8 === 7 && step >= 8; // the lead breathes every 8 bars
    if (!rest && (step % 2 === 0 || step % 4 === 3)) tone(musicBus, m.wave, mtof(note(m, deg) + 12), t, 0.14, 0.22 * x.arp * G);
    api.stats.notes++;
  }
  const advanceStep = () => { nextTime += 60 / music.bpm / 4; if (++step >= 16) { step = 0; bar++; } };
  api.render = (m, secs) => { init(); music = m; step = bar = 0; nextTime = 0.02; while (nextTime < secs) { playStep(nextTime); advanceStep(); } };
  api.renderSfx = name => { init(); SFX[name](0.01); };
  api.sfxNames = Object.keys(SFX);
  function tick() {
    if (!music || api.muted) { nextTime = ctx.currentTime + 0.05; return; }
    while (nextTime < ctx.currentTime + 0.15) {
      playStep(nextTime); advanceStep();
    }
  }

  api.init = init;
  api.setMusic = m => { music = m; if (ctx && !timer) { nextTime = ctx.currentTime + 0.05; timer = setInterval(tick, 40); } };
  api.stopMusic = () => { music = null; };
  api.setIntensity = n => { api.intensity = Math.max(0, Math.min(3, n)); };
  api.setMuted = on => {
    api.muted = on; localStorage.setItem('gobz:mute', on ? '1' : '0');
    if (master) master.gain.value = on ? 0 : 0.8;
  };
  return api;
}
