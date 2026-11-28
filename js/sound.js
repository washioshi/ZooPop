// ============================================================
//  効果音（音声ファイルを使わず、Web Audio でその場で音を作る）と振動
//  BGM は music.js
// ============================================================

const Sound = (() => {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let enabled = true;

  const unlockListeners = [];
  let hidden = false;

  // アプリを裏にしたら音を止め、戻ったら再開する
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    if (!ctx) return;
    if (hidden) ctx.suspend();
    else ctx.resume();
  });

  // スマホはタップした後でないと音が出せないので、最初のタップで呼ぶ
  function unlock() {
    const first = !ctx;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== "running" && !hidden) ctx.resume();
    if (first) unlockListeners.forEach((fn) => fn());
  }

  function ready() { return enabled && ctx && ctx.state === "running"; }

  function tone(freq, dur, o = {}) {
    if (!ready()) return;
    const t = ctx.currentTime + (o.at || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function noise(dur, o = {}) {
    if (!ready()) return;
    const t = ctx.currentTime + (o.at || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.filter || "lowpass";
    f.frequency.setValueAtTime(o.freq || 1000, t);
    if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.vol || 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ドレミ（コンボが続くほど高くなる）
  const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];

  return {
    unlock,
    get context() { return ctx; },
    onUnlock(fn) { unlockListeners.push(fn); },
    get enabled() { return enabled; },
    set enabled(v) { enabled = v; },

    button() { tone(660, 0.06, { type: "sine", vol: 0.15 }); },
    select() { tone(880, 0.05, { type: "triangle", vol: 0.12 }); },
    swap()   { tone(500, 0.09, { type: "triangle", vol: 0.16, slide: 760 }); },
    bad() {
      tone(220, 0.1, { type: "square", vol: 0.06 });
      tone(170, 0.12, { type: "square", vol: 0.06, at: 0.08 });
    },
    match(combo) {
      const n = SCALE[Math.min(combo - 1, SCALE.length - 1)];
      tone(n, 0.18, { type: "triangle", vol: 0.22 });
      tone(n * 2, 0.1, { type: "sine", vol: 0.06, at: 0.03 });
      noise(0.07, { vol: 0.07, freq: 4000, filter: "highpass" });
    },
    special() {
      [0, 1, 2, 3].forEach((i) => tone(784 * Math.pow(1.26, i), 0.12, { type: "sine", vol: 0.14, at: i * 0.05 }));
    },
    line() {
      noise(0.35, { vol: 0.3, freq: 500, slide: 7000, filter: "bandpass", q: 1.5 });
      tone(300, 0.3, { type: "sawtooth", vol: 0.04, slide: 1400 });
    },
    bomb() {
      noise(0.7, { vol: 0.6, freq: 1800, slide: 60 });
      tone(130, 0.55, { type: "sine", vol: 0.45, slide: 35 });
    },
    rainbow() {
      for (let i = 0; i < 12; i++) tone(523 * Math.pow(2, i / 6), 0.16, { type: "triangle", vol: 0.1, at: i * 0.035 });
    },
    rock() {
      noise(0.16, { vol: 0.35, freq: 800 });
      tone(120, 0.12, { type: "square", vol: 0.05 });
    },
    honey()  { tone(320, 0.3, { type: "sine", vol: 0.16, slide: 170 }); },
    vine()   { noise(0.12, { vol: 0.2, freq: 2500, filter: "bandpass", q: 3 }); },
    key() {
      tone(1319, 0.12, { type: "triangle", vol: 0.2 });
      tone(1760, 0.3, { type: "triangle", vol: 0.2, at: 0.1 });
    },
    shuffle() {
      for (let i = 0; i < 8; i++) tone(400 + i * 90, 0.07, { type: "triangle", vol: 0.09, at: i * 0.045 });
    },
    win() {
      const notes = [523, 659, 784, 1047, 784, 1047];
      const at = [0, 0.12, 0.24, 0.36, 0.52, 0.64];
      notes.forEach((n, i) => tone(n, i === 5 ? 0.6 : 0.16, { type: "triangle", vol: 0.2, at: at[i] }));
    },
    lose() {
      [392, 349, 311, 262].forEach((n, i) => tone(n, 0.3, { type: "triangle", vol: 0.16, at: i * 0.22 }));
    },
    collect() { tone(1568, 0.07, { type: "sine", vol: 0.07 }); },
    warn() {
      tone(988, 0.1, { type: "square", vol: 0.05 });
      tone(988, 0.14, { type: "square", vol: 0.05, at: 0.16 });
    },
    unlock() {
      [784, 988, 1175, 1568].forEach((n, i) => tone(n, 0.18, { type: "triangle", vol: 0.14, at: i * 0.07 }));
    },
    star(i) { tone(880 * Math.pow(1.26, i), 0.3, { type: "triangle", vol: 0.2 }); },
  };
})();

// 振動（Android の Chrome などで動く。iPhone の Safari は非対応）
const Haptics = {
  enabled: true,
  vibe(pattern) {
    if (!this.enabled || !navigator.vibrate) return;
    try { navigator.vibrate(pattern); } catch (e) { /* 非対応 */ }
  },
};
