// Sound made with Web Audio only, so the games need no files.
// Safari and phones: sound may only start inside a real tap or key press, an iPhone keeps it muted with the ring
// switch on silent unless the page also plays media, and a call or tab change stops it again.

export function createAudio() {
  let ctx = null, master = null, noise = null, clip = null;
  let muted = false, level = 1;
  try { muted = localStorage.getItem('muted') === '1'; } catch { /* no storage */ }

  const silentClip = () => {
    const n = 2000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    const text = (at, s) => { for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i); };
    text(0, 'RIFF'); v.setUint32(4, 36 + n, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); text(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
    return `data:audio/wav;base64,${btoa(String.fromCharCode(...b))}`;
  };

  function unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older */ }
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      ctx = new Context();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14; limiter.ratio.value = 6;
      limiter.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9 * level; master.connect(limiter);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      api.onready?.();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    try {
      if (!clip) { clip = new Audio(silentClip()); clip.loop = true; clip.setAttribute('playsinline', ''); }
      if (!muted) clip.play().catch(() => {});
    } catch { /* no media element */ }
  }
  for (const type of ['touchend', 'click', 'keydown', 'pointerup']) addEventListener(type, unlock, true);

  const live = () => ctx && ctx.state === 'running';

  /** One note. `to` slides to another pitch. */
  function tone(freq, { length = 0.2, type = 'sine', gain = 0.2, to, delay = 0, attack = 0.005, pan = 0 } = {}) {
    if (!live()) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g); route(g, pan); o.start(t); o.stop(t + length + 0.05);
  }
  function route(node, pan) {
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(master); } else node.connect(master);
  }
  /** A burst of noise through a filter. */
  function burst({ length = 0.2, gain = 0.3, freq = 800, type = 'lowpass', q = 0.8, delay = 0, to, pan = 0 } = {}) {
    if (!live()) return;
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    s.connect(f); f.connect(g); route(g, pan); s.start(t, Math.random()); s.stop(t + length + 0.05);
  }
  /** A sound that keeps running; call set({gain, freq, pan}) every frame. */
  function loop({ source = 'noise', filter = 'lowpass', freq = 500, q = 0.8, gain = 0 } = {}) {
    let node = null, f = null, g = null, p = null;
    const build = () => {
      if (source === 'noise') { node = ctx.createBufferSource(); node.buffer = noise; node.loop = true; } else { node = ctx.createOscillator(); node.type = source; node.frequency.value = freq; }
      f = ctx.createBiquadFilter(); f.type = filter; f.Q.value = q; f.frequency.value = freq;
      g = ctx.createGain(); g.gain.value = gain;
      node.connect(f); f.connect(g);
      if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); g.connect(p); p.connect(master); } else g.connect(master);
      node.start();
    };
    return {
      set(next) {
        if (!live()) return;
        if (!node) build();
        const t = ctx.currentTime;
        if (next.gain !== undefined) g.gain.setTargetAtTime(next.gain, t, 0.05);
        if (next.freq !== undefined) f.frequency.setTargetAtTime(next.freq, t, 0.05);
        if (next.pitch !== undefined && node.frequency) node.frequency.setTargetAtTime(next.pitch, t, 0.04);
        if (next.pan !== undefined && p) p.pan.setTargetAtTime(Math.max(-1, Math.min(1, next.pan)), t, 0.05);
      },
    };
  }

  const api = {
    tone, burst, loop,
    get time() { return ctx ? ctx.currentTime : 0; },
    get live() { return Boolean(live()); },
    /** For sounds that need their own nodes: the context and where they should go. */
    get ctx() { return ctx; },
    get out() { return master; },
    get noise() { return noise; },
    get muted() { return muted; },
    onready: null,
    toggle() {
      muted = !muted;
      try { localStorage.setItem('muted', muted ? '1' : '0'); } catch { /* no storage */ }
      if (master) master.gain.value = muted ? 0 : 0.9 * level;
      if (clip) { if (muted) clip.pause(); else clip.play().catch(() => {}); }
      return muted;
    },
    /** Silences everything while the game is paused or hidden. */
    hold(on) { if (master) master.gain.value = on || muted ? 0 : 0.9 * level; },
    /** Overall loudness, 0 to 1. */
    set volume(v) { level = v; if (master && !muted) master.gain.value = 0.9 * level; },
  };
  return api;
}
