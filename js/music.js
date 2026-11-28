// ============================================================
//  BGM（音声ファイルを使わず、Web Audio でその場で演奏する）
//  曲を変えたいときは、下の SONGS の楽譜を書きかえる
// ============================================================

// 楽譜の書き方（1文字のかたまり = 8分音符1つ。1小節 = 8つ）
//   "C5" … ド（数字はオクターブ。C D E F G A B、半音上げは "C#5"）
//   "-"  … 前の音をのばす
//   "."  … 休み
const SONGS = {
  // マップ・タイトル：のんびり
  map: {
    bpm: 104,
    chords: ["C", "Am", "F", "G", "C", "Am", "Dm", "G"],
    melody: [
      "E5 - G5 - C6 - G5 -",
      "A5 - - G5 E5 - C5 -",
      "F5 - A5 - C6 - A5 -",
      "G5 - - - D5 . . .",
      "E5 - G5 - C6 - D6 -",
      "E6 - D6 - C6 - A5 -",
      "F5 - A5 - G5 - F5 -",
      "D5 - E5 - D5 - . .",
    ],
    lead: "triangle", leadVol: 0.11,
    bass: "walk",      // ルートと5度を交互に
    chordStyle: "soft", // 1・3拍目にやわらかい和音
    drums: "light",
  },
  // ゲーム中：はずむ感じ
  game: {
    bpm: 136,
    chords: ["F", "G", "Em", "Am", "F", "G", "C", "C"],
    melody: [
      "C5 . A4 C5 F5 . E5 F5",
      "G5 . D5 . B4 . D5 .",
      "E5 . G5 . B5 - A5 G5",
      "A5 - - . E5 . C5 .",
      "F5 . A5 . C6 . A5 F5",
      "G5 . B5 . D6 - C6 B5",
      "C6 - G5 . E5 . G5 .",
      "C6 - - - . . . .",
    ],
    lead: "square", leadVol: 0.045,
    bass: "bounce",     // オクターブではねる
    chordStyle: "offbeat", // 裏拍で短い和音
    drums: "beat",
  },
};

const Music = (() => {
  const CHORDS = {
    C: [60, 64, 67], Dm: [62, 65, 69], Em: [64, 67, 71], F: [65, 69, 72],
    G: [67, 71, 74], Am: [69, 72, 76],
  };
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const VOLUME = 0.5;     // BGM全体の大きさ
  const PAUSE_VOLUME = 0.2;
  const LOOKAHEAD = 0.15; // 何秒先まで予約するか
  const STEPS = 8;        // 1小節あたりの音の数

  let enabled = true;
  let want = null;        // 鳴らしたい曲の名前（null = 止める）
  let cur = null;         // いま鳴っている曲 { name, song, bus, step, time }
  let paused = false;
  let timer = null;
  let noiseBuf = null;
  const parsed = {};

  const ctx = () => Sound.context;
  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // 楽譜の文字を [{ midi, len }]（null = 休み）に変換
  function parse(name) {
    if (parsed[name]) return parsed[name];
    const steps = [];
    SONGS[name].melody.join(" ").trim().split(/\s+/).forEach((tok) => {
      if (tok === "-") {
        for (let i = steps.length - 1; i >= 0; i--) {
          if (steps[i] === undefined) continue;
          if (steps[i]) steps[i].len++;
          break;
        }
        steps.push(undefined);
      } else if (tok === ".") {
        steps.push(null);
      } else {
        const m = tok.match(/^([A-G])(#?)(\d)$/);
        steps.push(m ? { midi: NOTE[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12, len: 1 } : null);
      }
    });
    return (parsed[name] = steps);
  }

  // ---------- 音を1つ鳴らす ----------
  function note(bus, midi, t, dur, type, vol, o = {}) {
    const c = ctx();
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq(midi), t);
    let out = osc;
    if (o.cutoff) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = o.cutoff;
      osc.connect(f);
      out = f;
    }
    const a = o.attack || 0.01;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function hit(bus, t, kind, vol) {
    const c = ctx();
    if (kind === "kick") {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.2);
      return;
    }
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    const g = c.createGain();
    const dur = kind === "snare" ? 0.12 : 0.04;
    f.type = kind === "snare" ? "bandpass" : "highpass";
    f.frequency.value = kind === "snare" ? 1800 : 7000;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(bus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ---------- 1ステップ分（8分音符1つ）を予約 ----------
  function playStep(p, t) {
    const { song, bus } = p;
    const stepDur = 60 / song.bpm / 2;
    const bar = Math.floor(p.step / STEPS) % song.chords.length;
    const s = p.step % STEPS;
    const chord = CHORDS[song.chords[bar]];
    const root = (chord[0] % 12) + 36;

    // メロディ
    const mel = parse(p.name)[p.step % (song.chords.length * STEPS)];
    if (mel) note(bus, mel.midi, t, mel.len * stepDur * 0.95, song.lead, song.leadVol);

    // ベース
    if (song.bass === "walk") {
      if (s % 2 === 0) note(bus, s % 4 === 0 ? root : root + 7, t, stepDur * 1.8, "triangle", 0.22, { cutoff: 900 });
    } else {
      note(bus, s % 2 ? root + 12 : root, t, stepDur * 0.8, "square", 0.07, { cutoff: 700 });
    }

    // 和音
    if (song.chordStyle === "soft") {
      if (s === 0 || s === 4) chord.forEach((m) => note(bus, m - 12, t, stepDur * 3.6, "sine", 0.035, { attack: 0.05 }));
    } else if (s % 2 === 1) {
      chord.forEach((m) => note(bus, m - 12, t, stepDur * 0.5, "triangle", 0.03));
    }

    // リズム
    if (song.drums === "light") {
      if (s === 0) hit(bus, t, "kick", 0.25);
      if (s % 2 === 1) hit(bus, t, "hat", 0.03);
    } else {
      if (s === 0 || s === 4 || s === 5) hit(bus, t, "kick", 0.4);
      if (s === 2 || s === 6) hit(bus, t, "snare", 0.12);
      hit(bus, t, "hat", s % 2 ? 0.05 : 0.025);
    }
  }

  function tick() {
    const c = ctx();
    if (!cur || !c) return;
    const stepDur = 60 / cur.song.bpm / 2;
    if (cur.time < c.currentTime) cur.time = c.currentTime + 0.05; // 遅れたら今から
    while (cur.time < c.currentTime + LOOKAHEAD) {
      playStep(cur, cur.time);
      cur.time += stepDur;
      cur.step++;
    }
  }

  function fadeOut(p) {
    const c = ctx();
    const now = c.currentTime;
    p.bus.gain.cancelScheduledValues(now);
    p.bus.gain.setValueAtTime(p.bus.gain.value, now);
    p.bus.gain.linearRampToValueAtTime(0, now + 0.4);
    setTimeout(() => p.bus.disconnect(), 800);
  }

  // 鳴らしたい曲と今の状態を合わせる
  function sync() {
    const c = ctx();
    if (!c) return; // まだ一度もタップされていない
    const target = enabled ? want : null;
    if (cur && cur.name === target) return;
    if (cur) { fadeOut(cur); cur = null; }
    if (!target) { clearInterval(timer); timer = null; return; }

    const bus = c.createGain();
    bus.gain.setValueAtTime(0, c.currentTime);
    bus.gain.linearRampToValueAtTime(paused ? PAUSE_VOLUME : VOLUME, c.currentTime + 0.6);
    bus.connect(c.destination);
    cur = { name: target, song: SONGS[target], bus, step: 0, time: c.currentTime + 0.1 };
    if (!timer) timer = setInterval(tick, 30);
    tick();
  }

  Sound.onUnlock(sync);

  return {
    get enabled() { return enabled; },
    set enabled(v) { enabled = v; sync(); },
    // 曲を変える（同じ曲なら続きから流れたまま）
    play(name) { want = name; sync(); },
    stop() { want = null; sync(); },
    // ポーズ中は小さく
    setPaused(v) {
      paused = v;
      if (!cur) return;
      const c = ctx();
      cur.bus.gain.cancelScheduledValues(c.currentTime);
      cur.bus.gain.setValueAtTime(cur.bus.gain.value, c.currentTime);
      cur.bus.gain.linearRampToValueAtTime(v ? PAUSE_VOLUME : VOLUME, c.currentTime + 0.3);
    },
  };
})();
