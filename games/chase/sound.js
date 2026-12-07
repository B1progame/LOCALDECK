// The sound of Night Pursuit: an engine built from firing pulses, sirens, rotor, and a radio with three stations.
// All music is written here and played by small synthesizers with reverb and echo. No samples, no files.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// ---------- the radio ----------
// Chords are midi notes. A melody is written as [step, note, length in steps] per bar, 16 steps to the bar.
export const STATIONS = [
  {
    name: 'Harbour Lights 92.4', tempo: 84, swing: 0.16,
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65], [53, 57, 60, 64], [52, 55, 59, 62], [57, 60, 64, 67], [55, 59, 62, 69]],
    bass: [41, 40, 38, 43, 41, 40, 45, 43],
    melody: [[[0, 76, 3], [6, 72, 2], [10, 69, 4]], [[2, 71, 2], [4, 74, 6]], [[0, 72, 3], [4, 69, 2], [8, 65, 6]], [[4, 67, 2], [6, 71, 2], [8, 74, 7]], [[0, 76, 2], [3, 77, 1], [4, 79, 6]], [[2, 76, 2], [6, 74, 8]], [[0, 72, 4], [6, 76, 2], [8, 81, 6]], [[0, 79, 8], [10, 74, 4]]],
  },
  {
    name: 'Night Drive 104.7', tempo: 106, swing: 0,
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]],
    bass: [33, 29, 36, 31, 33, 29, 38, 28],
    melody: [[[0, 76, 6], [8, 74, 2], [10, 72, 6]], [[0, 69, 12]], [[0, 72, 4], [4, 76, 4], [8, 79, 8]], [[0, 74, 12]], [[0, 76, 6], [8, 79, 2], [10, 81, 6]], [[0, 77, 8], [8, 72, 8]], [[0, 74, 4], [4, 77, 4], [8, 81, 8]], [[0, 80, 8], [8, 76, 8]]],
  },
  {
    name: 'Einsatzfunk (Score)', tempo: 128, swing: 0,
    chords: [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64], [50, 57, 62, 65], [46, 53, 58, 62], [43, 55, 58, 62], [45, 57, 61, 64]],
    bass: [26, 22, 29, 24, 26, 22, 31, 33],
    melody: [[[0, 74, 8], [8, 77, 8]], [[0, 77, 6], [6, 74, 10]], [[0, 72, 8], [8, 81, 8]], [[0, 79, 12], [12, 76, 4]], [[0, 74, 4], [4, 77, 4], [8, 81, 8]], [[0, 82, 12], [12, 81, 4]], [[0, 79, 8], [8, 74, 8]], [[0, 76, 8], [8, 73, 8]]],
  },
];

function createRadio(audio) {
  let rig = null, station = 0, step = 0, next = 0;
  function build() {
    const ctx = audio.ctx;
    const out = ctx.createGain(); out.gain.value = 0.55;
    const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -18; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    out.connect(glue); glue.connect(audio.out);
    // a hall made of fading noise
    const reverb = ctx.createConvolver(), length = Math.floor(ctx.sampleRate * 2.6), impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = impulse.getChannelData(c); let last = 0; for (let i = 0; i < length; i++) { last = last * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = last * (1 - i / length) ** 3; } }
    reverb.buffer = impulse;
    const hall = ctx.createGain(); hall.gain.value = 0.55; hall.connect(reverb); reverb.connect(out);
    const echo = ctx.createDelay(1), back = ctx.createGain(), dull = ctx.createBiquadFilter(), send = ctx.createGain();
    back.gain.value = 0.34; dull.type = 'lowpass'; dull.frequency.value = 2400; send.gain.value = 0.3;
    send.connect(echo); echo.connect(dull); dull.connect(back); back.connect(echo); dull.connect(out);
    rig = { ctx, out, hall, echo, send };
  }
  /** One note of a synthesizer voice. */
  function note(t, midi, length, { type = 'sawtooth', gain = 0.1, attack = 0.01, release = 0.15, cutoff = 3000, sweep = 0, detune = 0, voices = 1, hall = 0, echo = 0, pan = 0, fm = 0, ratio = 2 }) {
    const { ctx, out } = rig, amp = ctx.createGain(), filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(cutoff + sweep, t);
    if (sweep) filter.frequency.exponentialRampToValueAtTime(cutoff, t + Math.min(length, 0.35));
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.setTargetAtTime(gain * 0.7, t + attack, length * 0.4);
    amp.gain.setTargetAtTime(0.0001, t + length, release / 3);
    const end = t + length + release + 0.05;
    for (let v = 0; v < voices; v++) {
      const osc = ctx.createOscillator();
      osc.type = type; osc.frequency.value = hz(midi); osc.detune.value = voices > 1 ? (v / (voices - 1) - 0.5) * detune * 2 : 0;
      if (fm) {
        const mod = ctx.createOscillator(), depth = ctx.createGain();
        mod.frequency.value = hz(midi) * ratio;
        depth.gain.setValueAtTime(hz(midi) * fm, t); depth.gain.exponentialRampToValueAtTime(1, t + length);
        mod.connect(depth); depth.connect(osc.frequency); mod.start(t); mod.stop(end);
      }
      osc.connect(filter); osc.start(t); osc.stop(end);
    }
    filter.connect(amp);
    let last = amp;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; amp.connect(p); last = p; }
    last.connect(out);
    for (const [amount, target] of [[hall, rig.hall], [echo, rig.send]]) if (amount) { const g = ctx.createGain(); g.gain.value = amount; last.connect(g); g.connect(target); }
  }
  function kick(t, gain = 0.5, from = 120) {
    const { ctx, out } = rig, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.35);
  }
  function hiss(t, { gain = 0.1, freq = 7000, type = 'highpass', length = 0.05, hall = 0, q = 0.8 }) {
    const { ctx, out } = rig, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = audio.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f); f.connect(g); g.connect(out);
    if (hall) { const h = ctx.createGain(); h.gain.value = hall; g.connect(h); h.connect(rig.hall); }
    s.start(t, Math.random()); s.stop(t + length + 0.02);
  }

  function play(t, at, intensity) {
    const song = STATIONS[station], beat = 60 / song.tempo, bar = Math.floor(at / 16) % song.chords.length, s = at % 16;
    const chord = song.chords[bar], root = song.bass[bar], phrase = Math.floor(at / 16 / song.chords.length);
    const lead = song.melody[bar].filter(m => m[0] === s);
    if (station === 0) {
      // soft electric piano, round bass, brushed drums
      if (s === 0 || s === 10) chord.forEach((n, i) => note(t + i * 0.018, n, beat * (s ? 1.2 : 2.2), { type: 'sine', fm: 1.4, ratio: 1, gain: 0.055, release: 0.8, hall: 0.35, pan: (i - 1.5) * 0.22 }));
      if (s === 0 || s === 6 || s === 8 || s === 14) note(t, root + (s === 14 ? 7 : s === 6 ? 12 : 0), beat * 0.7, { type: 'triangle', gain: 0.13, cutoff: 500, release: 0.1 });
      if (s === 0 || s === 9) kick(t, 0.3, 90);
      if (s === 4 || s === 12) hiss(t, { gain: 0.07, freq: 2200, type: 'bandpass', length: 0.18, hall: 0.4 });
      if (s % 2 === 0) hiss(t, { gain: s % 4 ? 0.022 : 0.035, freq: 8500, length: 0.045 });
      if (phrase % 3 !== 0) for (const [, n, len] of lead) note(t, n, beat * len / 4, { type: 'sine', fm: 0.6, ratio: 4, gain: 0.06, attack: 0.008, release: 0.5, hall: 0.4, echo: 0.5 });
    } else if (station === 1) {
      // wide pads, rolling octave bass, arpeggio, gated snare
      if (s === 0) for (const n of chord) note(t, n, beat * 3.9, { voices: 3, detune: 11, gain: 0.021, attack: 0.25, release: 0.6, cutoff: 1500 + intensity * 900, hall: 0.4 });
      if (s % 2 === 0) note(t, root + (s % 4 ? 12 : 0), beat * 0.42, { type: 'sawtooth', gain: 0.075, cutoff: 260, sweep: 900, release: 0.06 });
      if (s % 4 === 0) kick(t, 0.46);
      if (s === 4 || s === 12) { hiss(t, { gain: 0.17, freq: 1700, type: 'bandpass', length: 0.2, hall: 0.9, q: 0.5 }); note(t, 52, 0.08, { type: 'triangle', gain: 0.1, release: 0.05 }); }
      hiss(t, { gain: s % 4 === 2 ? 0.06 : 0.025, freq: 9000, length: s % 4 === 2 ? 0.09 : 0.03 });
      const arp = chord[[0, 1, 2, 1][s % 4]] + 12 + (s >= 8 ? 12 : 0) - (s >= 12 ? 12 : 0);
      if (phrase > 0 || bar > 3) note(t, arp, beat * 0.22, { type: 'square', gain: 0.016, cutoff: 1800, sweep: 2200, release: 0.07, echo: 0.7, pan: s % 2 ? 0.35 : -0.35 });
      if (phrase % 2 === 1) for (const [, n, len] of lead) note(t, n, beat * len / 4, { voices: 2, detune: 8, gain: 0.04, cutoff: 3200, attack: 0.03, release: 0.4, hall: 0.35, echo: 0.55 });
    } else {
      // the chase score: low strings drive in eighths, the drums grow with the number of stars
      const pulse = [0, 0, 12, 0, 7, 0, 12, 10];
      if (s % 2 === 0) note(t, root + 12 + pulse[s / 2], beat * 0.4, { voices: 2, detune: 9, gain: 0.07, cutoff: 500 + intensity * 700, sweep: 600, release: 0.08, hall: 0.15 });
      if (s === 0) for (const n of chord) note(t, n, beat * 3.9, { voices: 4, detune: 13, gain: 0.011 + intensity * 0.008, attack: 0.5, release: 0.7, cutoff: 1100 + intensity * 2200, hall: 0.6 });
      if (s === 0 || s === 8 || (intensity > 0.3 && s === 11) || (intensity > 0.6 && (s === 3 || s === 14))) { kick(t, 0.55, 95); hiss(t, { gain: 0.09, freq: 220, type: 'lowpass', length: 0.35, hall: 0.8 }); }
      if (s === 4 || s === 12) hiss(t, { gain: 0.1 + intensity * 0.06, freq: 1400, type: 'bandpass', length: 0.22, hall: 0.8, q: 0.6 });
      if (intensity > 0.2 && s % 2 === 0) hiss(t, { gain: 0.028, freq: 9500, length: 0.03 });
      if (intensity > 0.45 && s % 4 !== 0) note(t, chord[s % chord.length] + 24, beat * 0.12, { type: 'square', gain: 0.009, cutoff: 2600, release: 0.05, echo: 0.4 });
      if (intensity > 0.55 || phrase % 2) for (const [, n, len] of lead) for (const octave of [0, -12]) note(t, n + octave, beat * len / 4, { voices: 3, detune: 14, gain: 0.022 + intensity * 0.012, cutoff: 900, sweep: 2400, attack: 0.06, release: 0.45, hall: 0.55 });
      // a rising swell before the phrase repeats
      if (bar === song.chords.length - 1 && s === 8) hiss(t, { gain: 0.05 + intensity * 0.05, freq: 3000, type: 'highpass', length: beat * 2, hall: 0.9 });
    }
  }

  return {
    level: 1,
    get station() { return station; },
    get name() { return STATIONS[station]?.name; },
    tune(to) { station = to; step = 0; next = 0; },
    update(intensity, on) {
      if (!audio.live) return;
      if (!rig) build();
      rig.out.gain.setTargetAtTime(on && station < STATIONS.length ? 0.55 * this.level : 0, audio.ctx.currentTime, 0.3);
      if (!on || station >= STATIONS.length) { next = 0; return; }
      const song = STATIONS[station], sixteenth = 15 / song.tempo;
      rig.echo.delayTime.value = sixteenth * 3;
      if (next < audio.ctx.currentTime) next = audio.ctx.currentTime + 0.06;
      while (next < audio.ctx.currentTime + 0.2) {
        play(next + (step % 2 ? sixteenth * song.swing : 0), step, intensity);
        step++; next += sixteenth;
      }
    },
  };
}

// ---------- the engine ----------
function createEngine(audio) {
  let rig = null;
  function build() {
    const ctx = audio.ctx;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(audio.out);
    const shape = ctx.createWaveShaper(), curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 255.5 - 1; curve[i] = Math.tanh(x * 2.6); }
    shape.curve = curve;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 600; filter.Q.value = 1.4;
    shape.connect(filter); filter.connect(out);
    const parts = [[1, 'sawtooth', 0.5], [0.5, 'square', 0.35], [1.504, 'sawtooth', 0.16], [2, 'triangle', 0.14], [0.25, 'sine', 0.5]].map(([ratio, type, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; g.gain.value = level; o.connect(g); g.connect(shape); o.start();
      return { o, ratio };
    });
    // the uneven beat of the cylinders
    const wobble = ctx.createOscillator(), depth = ctx.createGain(); wobble.type = 'sawtooth'; depth.gain.value = 0.2;
    wobble.connect(depth); depth.connect(out.gain); wobble.start();
    const intake = ctx.createBufferSource(), band = ctx.createBiquadFilter(), air = ctx.createGain();
    intake.buffer = audio.noise; intake.loop = true; band.type = 'bandpass'; band.Q.value = 0.9; air.gain.value = 0;
    intake.connect(band); band.connect(air); air.connect(audio.out); intake.start();
    rig = { out, filter, parts, wobble, depth, band, air };
  }
  return {
    set(rpm, throttle, on) {
      if (!audio.live) return;
      if (!rig) build();
      const t = audio.ctx.currentTime, base = rpm / 60 * 2.1;
      for (const { o, ratio } of rig.parts) o.frequency.setTargetAtTime(base * ratio, t, 0.035);
      rig.wobble.frequency.setTargetAtTime(base * 0.25, t, 0.035);
      rig.filter.frequency.setTargetAtTime(260 + rpm * 0.17 + throttle * 1300, t, 0.05);
      const level = on ? 0.075 + throttle * 0.07 : 0;
      rig.out.gain.setTargetAtTime(level, t, 0.06);
      rig.depth.gain.setTargetAtTime(level * (rpm < 2200 ? 0.5 : 0.18), t, 0.06);
      rig.band.frequency.setTargetAtTime(500 + rpm * 0.35, t, 0.05);
      rig.air.gain.setTargetAtTime(on ? throttle * (rpm / 7600) * 0.07 : 0, t, 0.08);
    },
  };
}

export function createSound(audio) {
  const radio = createRadio(audio), engine = createEngine(audio);
  const wind = audio.loop({ filter: 'lowpass', freq: 500 });
  const screech = audio.loop({ filter: 'bandpass', freq: 1500, q: 6 });
  const gravel = audio.loop({ filter: 'bandpass', freq: 420, q: 0.7 });
  const scrape = audio.loop({ filter: 'bandpass', freq: 3400, q: 2.5 });
  const sirens = [0, 1, 2].map(() => audio.loop({ source: 'sawtooth', filter: 'bandpass', freq: 1300, q: 1.2 }));
  const rotor = audio.loop({ filter: 'lowpass', freq: 240 });
  const horn = [370, 466].map(f => audio.loop({ source: 'sawtooth', filter: 'lowpass', freq: 1500 }));
  const sea = audio.loop({ filter: 'lowpass', freq: 420 });
  const rain = audio.loop({ filter: 'highpass', freq: 1800 });
  const jet = audio.loop({ source: 'sawtooth', filter: 'lowpass', freq: 700 });
  let scraping = 0;

  return {
    radio,
    chime(notes, gap = 0.09, gain = 0.1) { notes.forEach((n, i) => audio.tone(hz(n), { delay: i * gap, length: 0.45, type: 'triangle', gain })); },
    shift() { audio.burst({ length: 0.09, gain: 0.12, freq: 900, type: 'bandpass' }); },
    crash(force, pan = 0) {
      const loud = clamp(force / 22, 0.1, 1);
      audio.burst({ length: 0.12 + loud * 0.3, gain: 0.75 * loud, freq: 2600, to: 120, pan });
      audio.tone(95, { length: 0.3, gain: 0.55 * loud, to: 34, pan });
      for (const f of [210, 347, 589]) audio.tone(f * (0.9 + Math.random() * 0.2), { delay: 0.01, length: 0.18 + loud * 0.25, type: 'square', gain: 0.05 * loud, pan });
      if (force > 7) for (let i = 0; i < 14; i++) audio.tone(2500 + Math.random() * 4500, { delay: 0.03 + Math.random() * 0.45, length: 0.07, type: 'triangle', gain: 0.028 * loud, pan: pan + Math.random() - 0.5 });
      scraping = Math.max(scraping, loud * 0.5);
    },
    knock(pan) { audio.burst({ length: 0.16, gain: 0.28, freq: 700, pan }); audio.tone(180, { length: 0.1, gain: 0.2, to: 90, pan }); },
    pop() { audio.burst({ length: 0.09, gain: 0.7, freq: 2000 }); audio.burst({ delay: 0.08, length: 0.9, gain: 0.16, freq: 5200, type: 'highpass' }); },
    shot(distance, pan) {
      const near = clamp(1 - distance / 160, 0.15, 1);
      audio.burst({ length: 0.14, gain: 0.42 * near, freq: 1800, to: 200, pan });
      audio.tone(120, { length: 0.09, gain: 0.22 * near, to: 50, pan });
    },
    ricochet(pan) { audio.tone(2800 + Math.random() * 1500, { length: 0.22, gain: 0.06, to: 700, type: 'triangle', pan }); },
    splash() { audio.burst({ length: 1.2, gain: 0.6, freq: 900, to: 150 }); },
    thunder(delay = 0) { audio.burst({ delay, length: 2.6, gain: 0.55, freq: 380, to: 45 }); audio.burst({ delay: delay + 0.35, length: 1.6, gain: 0.3, freq: 220, to: 40 }); },
    blast(distance = 0, pan = 0) { const near = clamp(1 - distance / 220, 0.1, 1); audio.burst({ length: 0.7, gain: 0.8 * near, freq: 1500, to: 60, pan }); audio.tone(70, { length: 0.5, gain: 0.5 * near, to: 28, pan }); },
    /** state: { play, rpm, throttle, speed, slip, offroad, horn, boost, sirens: [{distance, pan, closing}], rotor, shore, intensity, music } */
    update(time, dt, state) {
      scraping = Math.max(0, scraping - dt * 1.6);
      engine.set(state.rpm, state.throttle, state.play);
      wind.set({ gain: state.play ? clamp(state.speed / 65) ** 1.6 * 0.4 + (state.boost ? 0.12 : 0) : 0, freq: 300 + state.speed * 26 });
      screech.set({ gain: state.play && state.slip > 4.5 ? clamp((state.slip - 4.5) / 9) * 0.22 : 0, freq: 1250 + clamp(state.slip / 20) * 600 + Math.sin(time * 37) * 60 });
      gravel.set({ gain: state.play && state.offroad ? clamp(state.speed / 22) * 0.3 : 0, freq: 380 + state.speed * 8 });
      scrape.set({ gain: state.play ? scraping * 0.22 : 0, freq: 3000 + Math.random() * 900 });
      sirens.forEach((siren, i) => {
        const s = state.sirens[i];
        if (!s || !state.play) return siren.set({ gain: 0 });
        // wail, yelp and two tone, each shifted by how fast it comes closer
        const doppler = 1 + clamp(s.closing / 340, -0.12, 0.12);
        const wave = i === 0 ? 660 + Math.sin(time * 2.3) * 270 : i === 1 ? 760 + ((time * 3.6) % 1) * 560 : Math.floor(time * 1.9) % 2 ? 590 : 440;
        siren.set({ gain: 0.1 * clamp(1 - s.distance / 190) ** 2, pitch: wave * doppler, freq: 600 + 1900 * clamp(1 - s.distance / 120), pan: s.pan });
      });
      rotor.set({ gain: state.play && state.rotor ? state.rotor * (0.2 + Math.max(0, Math.sin(time * 74)) * 0.55) : 0, freq: 190 + state.rotor * 260 });
      horn.forEach((h, i) => h.set({ gain: state.horn && state.play ? 0.075 : 0, pitch: i ? 466 : 370, freq: 1500 }));
      sea.set({ gain: state.shore * (0.1 + Math.sin(time * 0.7) * 0.05), freq: 420 + Math.sin(time * 0.7) * 160 });
      rain.set({ gain: (state.rain || 0) * 0.16, freq: 1500 });
      jet.set({ gain: state.play && state.prop ? 0.05 + state.prop * 0.06 : 0, pitch: 55 + (state.prop || 0) * 70, freq: 420 + (state.prop || 0) * 700 });
      radio.update(state.intensity, state.music);
    },
  };
}
