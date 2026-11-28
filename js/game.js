// ============================================================
//  ゲームの進行：操作 → engine に1手を頼む → 結果を順番に演出 → クリア/失敗
// ============================================================

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

const Game = (() => {
  const $ = (id) => document.getElementById(id);
  let engine = null;
  let view = null;
  let stageIndex = 0;
  let busy = false;     // 演出中は操作できない
  let ended = false;    // クリア or 失敗した
  let paused = false;
  let selected = null;  // タップで選んでいるマス [行, 列]
  let drag = null;      // スワイプ中の情報
  let hintTimer = null;
  let goalEls = [];
  let gen = 0;          // ステージを始め直すたびに増える（古い演出を止めるため）
  let shownScore = 0;   // 画面に出ているスコア（数字を少しずつ増やす）
  let scoreAnim = 0;
  let warned = false;   // 「のこり5手」を出したか
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function init() {
    view = new BoardView($("board"));
    $("board").addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", () => { drag = null; });
  }

  // ---------- ステージ開始 ----------
  function start(i) {
    gen++;
    stageIndex = i;
    engine = new Engine(STAGES[i]);
    ended = false;
    busy = false;
    paused = false;
    drag = null;
    select(null);
    shownScore = 0;
    warned = engine.moves <= 5;
    Music.setPaused(false);
    Music.play("game"); // 「もう一回」のときも曲を流しなおす
    view.setup(engine.snapshot());
    $("stage-label").textContent = `ステージ ${i + 1}`;
    buildGoals();
    const [s2, s3] = engine.stage.stars;
    const max = s3 * 1.15;
    $("mark2").style.left = (s2 / max) * 100 + "%";
    $("mark3").style.left = (s3 / max) * 100 + "%";
    updateHud();
    view.banner("スタート！", "start");
    resetHint();
  }

  // ---------- 操作 ----------
  function cellFromEvent(e) {
    const rect = $("board").getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * SIZE);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * SIZE);
    return inBoard(r, c) ? [r, c] : null;
  }

  function onDown(e) {
    if (!engine || busy || ended || paused || !e.isPrimary) return; // 2本目の指は無視
    const rc = cellFromEvent(e);
    if (!rc) return;
    Sound.unlock();
    drag = { r: rc[0], c: rc[1], x: e.clientX, y: e.clientY, moved: false };
    resetHint();
  }

  function onMove(e) {
    if (!drag || drag.moved || !e.isPrimary) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const th = ($("board").getBoundingClientRect().width / SIZE) * 0.3; // 1マスの3割動いたらスワイプ
    if (Math.max(Math.abs(dx), Math.abs(dy)) < th) return;
    drag.moved = true;
    let r2 = drag.r, c2 = drag.c;
    if (Math.abs(dx) > Math.abs(dy)) c2 += dx > 0 ? 1 : -1;
    else r2 += dy > 0 ? 1 : -1;
    select(null);
    trySwap(drag.r, drag.c, r2, c2);
  }

  function onUp(e) {
    if (!e.isPrimary) return;
    if (drag && !drag.moved) tap(drag.r, drag.c);
    drag = null;
  }

  function tap(r, c) {
    if (busy || ended) return;
    if (!engine.isMovable(engine.cells[r][c])) { select(null); return; }
    if (!selected) { select([r, c]); Sound.select(); return; }
    if (selected[0] === r && selected[1] === c) { select(null); return; }
    if (Math.abs(selected[0] - r) + Math.abs(selected[1] - c) === 1) {
      const s = selected;
      select(null);
      trySwap(s[0], s[1], r, c);
      return;
    }
    select([r, c]);
    Sound.select();
  }

  function select(rc) {
    selected = rc;
    if (view) view.select(rc ? rc[0] : null, rc ? rc[1] : null);
  }

  async function trySwap(r1, c1, r2, c2) {
    if (busy || ended || paused) return;
    if (!inBoard(r2, c2)) return;
    if (!engine.canSwap(r1, c1, r2, c2)) {
      Sound.bad();
      const d = view.pieceAt(r1, c1);
      if (d) view.restartAnim(d.inner, "nope");
      return;
    }
    busy = true;
    clearHint();
    const g = gen;
    const res = engine.swap(r1, c1, r2, c2);
    await play(res.steps, g);
    if (g !== gen) return; // 途中でやりなおし・マップに戻った
    updateHud();
    if (res.ok && engine.status === "play" && engine.moves <= 5 && !warned) {
      warned = true;
      view.banner(`のこり ${engine.moves}手！`, "warn");
      Sound.warn();
      Haptics.vibe([20, 60, 20]);
    }
    if (res.ok && engine.status === "win") await win(g);
    else if (res.ok && engine.status === "lose") await lose(g);
    if (g !== gen) return;
    busy = false;
    resetHint();
  }

  // ---------- 演出の再生 ----------
  async function play(steps, g) {
    for (const s of steps) {
      if (g !== gen) return;
      switch (s.t) {
        case "swap":
          Sound.swap();
          await wait(view.sync(s.snap, { dur: 170, ease: "ease-out" }) + 10);
          break;
        case "back":
          Sound.bad();
          await wait(view.sync(s.snap, { dur: 170, ease: "ease-in-out" }) + 40);
          break;
        case "clear":
          await playClear(s);
          break;
        case "fall":
          await wait(view.sync(s.snap, { from: s.from }) + 20);
          break;
        case "keys":
          Sound.key();
          Haptics.vibe(30);
          view.sync(s.snap, { removeClass: "collected" });
          s.got.forEach((g) => view.popup(rowOf(g.k), colOf(g.k), "宝箱オープン！", "gold"));
          updateHud();
          await wait(500);
          break;
        case "honey":
          Sound.honey();
          view.sync(s.snap, {});
          view.popup(rowOf(s.k), colOf(s.k), "ハチミツが広がった！", "honey");
          await wait(450);
          break;
        case "shuffle":
          Sound.shuffle();
          view.banner("シャッフル！");
          await wait(500);
          view.sync(s.snap, {});
          await wait(600);
          break;
        case "bonus":
          view.sync(s.snap, {});
          Sound.special();
          await wait(500);
          break;
      }
    }
  }

  const COMBO_WORDS = ["", "", "いいね！", "すごい！", "すばらしい！", "さいこう！", "かみわざ！"];

  async function playClear(s) {
    const kinds = new Set(s.effects.map((e) => e.kind));
    for (const ef of s.effects) {
      if (ef.kind === "line") view.beam(ef.r, ef.c, ef.dir, ef.w || 1);
      else if (ef.kind === "bomb") view.blast(ef.r, ef.c, ef.rad);
      else if (ef.kind === "rainbow") view.rainbowBurst(ef.r, ef.c, ef.targets);
      else if (ef.kind === "rainbowAll") view.flash();
    }
    if (kinds.has("line")) Sound.line();
    if (kinds.has("bomb")) Sound.bomb();
    if (kinds.has("rainbow") || kinds.has("rainbowAll")) Sound.rainbow();
    if (kinds.has("bomb") || kinds.has("rainbowAll")) Haptics.vibe([40, 30, 70]);
    else if (kinds.size) Haptics.vibe(25);
    else Haptics.vibe(8);

    if (s.blocks.some((b) => b.kind === "rock")) Sound.rock();
    if (s.blocks.some((b) => b.kind === "honey")) Sound.honey();
    if (s.vines.length) Sound.vine();
    Sound.match(s.combo);
    if (s.created.length) setTimeout(() => Sound.special(), 130);

    const parts = s.cleared.map((x) => ({
      r: rowOf(x.k), c: colOf(x.k), color: x.type >= 0 ? CHARS[x.type].color : "#ffffff",
    }));
    for (const b of s.blocks) {
      if (b.broken) parts.push({ r: rowOf(b.k), c: colOf(b.k), color: b.kind === "rock" ? "#8a8a8a" : "#f2b632" });
    }
    view.particles(parts);
    flyToGoals(s);
    view.sync(s.snap, {});

    if (s.cleared.length) {
      let ar = 0, ac = 0;
      for (const x of s.cleared) { ar += rowOf(x.k); ac += colOf(x.k); }
      view.popup(Math.round(ar / s.cleared.length), Math.round(ac / s.cleared.length), "+" + s.gain);
    }
    if (s.combo >= 2) view.banner(`${COMBO_WORDS[Math.min(s.combo, 6)]} ${s.combo}れんさ`, "combo");
    updateHud();
    await wait(s.effects.length ? 380 : 260);
  }

  // ---------- クリア・失敗 ----------
  async function win(g) {
    ended = true;
    Music.stop(); // ファンファーレを聞かせるため
    Sound.win();
    Haptics.vibe([30, 40, 30, 40, 60]);
    view.banner("ステージクリア！", "clear");
    await wait(1400);
    if (g !== gen) return;
    if (engine.moves > 0) {
      view.banner("ボーナスタイム！", "bonus");
      await wait(900);
    }
    await play(engine.bonus(), g);
    if (g !== gen) return;
    updateHud();
    await wait(500);
    if (g !== gen) return;
    const stars = engine.starsFor(engine.score);
    const firstClear = Save.stars(stageIndex) === 0;
    const isBest = Save.record(stageIndex, stars, engine.score);
    App.showResult({ win: true, stage: stageIndex, stars, score: engine.score, isBest, firstClear });
  }

  async function lose(g) {
    ended = true;
    Music.stop();
    Sound.lose();
    view.banner("手数がなくなった…", "lose");
    await wait(1400);
    if (g !== gen) return;
    App.showResult({ win: false, stage: stageIndex, goals: engine.goalState(), score: engine.score });
  }

  // ---------- 画面上部の表示 ----------
  function goalIcon(g) {
    switch (g.kind) {
      case "collect": return CHARS[g.type].img;
      case "rock": return IMG.rock;
      case "vine": return IMG.vineIcon;
      case "honey": return IMG.honey;
      case "key": return IMG.chest;
      default: return null;
    }
  }

  function goalHTML(g) {
    const icon = goalIcon(g);
    const pic = icon ? `<img src="${icon}" alt="">` : `<span class="score-ico">★</span>`;
    const n = g.kind === "score" ? g.count.toLocaleString() : g.remaining;
    return `${pic}<span class="cnt">${n}</span>`;
  }

  function buildGoals() {
    const box = $("goals");
    box.innerHTML = "";
    goalEls = engine.goalState().map((g) => {
      const d = div("goal" + (g.kind === "score" ? " wide" : ""), box);
      d.innerHTML = goalHTML(g);
      d._last = null;
      d._g = g;
      return d;
    });
  }

  function updateHud() {
    if (!engine) return;
    $("moves").textContent = engine.moves;
    $("moves-box").classList.toggle("low", engine.moves <= 5 && !ended);
    countScore(engine.score);
    const [s2, s3] = engine.stage.stars;
    const max = s3 * 1.15;
    $("star-fill").style.width = Math.min(100, (engine.score / max) * 100) + "%";
    $("mark2").classList.toggle("on", engine.score >= s2);
    $("mark3").classList.toggle("on", engine.score >= s3);

    engine.goalState().forEach((g, i) => {
      const d = goalEls[i];
      if (!d) return;
      const cnt = d.querySelector(".cnt");
      const text = g.done ? "✔" : g.kind === "score" ? g.remaining.toLocaleString() : String(g.remaining);
      if (d._last !== null && d._last !== text) view.restartAnim(d, "bump");
      d._last = text;
      cnt.textContent = text;
      d.classList.toggle("done", g.done);
    });
  }

  // スコアの数字をパラパラと増やす
  function countScore(to) {
    cancelAnimationFrame(scoreAnim);
    const from = shownScore;
    if (to <= from || reduceMotion) { shownScore = to; $("score").textContent = to.toLocaleString(); return; }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.max(0, Math.min(1, (now - t0) / 450));
      shownScore = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      $("score").textContent = shownScore.toLocaleString();
      if (p < 1) scoreAnim = requestAnimationFrame(step);
    };
    scoreAnim = requestAnimationFrame(step);
    setTimeout(() => {
      if (shownScore !== to && engine && engine.score === to) { shownScore = to; $("score").textContent = to.toLocaleString(); }
    }, 600);
  }

  // ---------- 消したものが上の目標へ飛んでいく ----------
  function goalElFor(kind, type) {
    return goalEls.find((d) => d._g.kind === kind && (kind !== "collect" || d._g.type === type) && !d.classList.contains("done"));
  }
  function flyToGoals(s) {
    if (reduceMotion || !document.body.animate) return;
    const list = [];
    for (const x of s.cleared) {
      const d = x.type >= 0 && goalElFor("collect", x.type);
      if (d) list.push([x.k, CHARS[x.type].img, d]);
    }
    for (const b of s.blocks) {
      const d = b.broken && goalElFor(b.kind);
      if (d) list.push([b.k, b.kind === "rock" ? IMG.rock : IMG.honey, d]);
    }
    for (const k of s.vines) {
      const d = goalElFor("vine");
      if (d) list.push([k, IMG.vineIcon, d]);
    }
    if (!list.length) return;
    const board = $("board").getBoundingClientRect();
    const cs = board.width / SIZE;
    list.slice(0, 14).forEach(([k, src, goal], i) => {
      const to = (goal.querySelector("img") || goal).getBoundingClientRect();
      const x0 = board.left + colOf(k) * cs, y0 = board.top + rowOf(k) * cs;
      const dx = to.left + to.width / 2 - (x0 + cs / 2), dy = to.top + to.height / 2 - (y0 + cs / 2);
      const f = img(src, "flyer", document.body);
      f.style.left = x0 + "px";
      f.style.top = y0 + "px";
      f.style.width = f.style.height = cs + "px";
      const a = f.animate([
        { transform: "translate(0,0) scale(1)" },
        { transform: `translate(${dx * 0.3 + (i % 2 ? 26 : -26)}px, ${dy * 0.2 - 24}px) scale(1.15)`, offset: 0.3 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.45)` },
      ], { duration: 620, delay: 120 + i * 35, easing: "cubic-bezier(.45,0,.75,1)", fill: "both" });
      a.onfinish = () => {
        f.remove();
        view.restartAnim(goal, "bump");
        if (i % 3 === 0) Sound.collect();
      };
    });
  }

  // ---------- ヒント（しばらく動かさないと光る） ----------
  function resetHint() {
    clearTimeout(hintTimer);
    if (view) view.clearHint();
    if (!engine || ended) return;
    hintTimer = setTimeout(() => {
      if (busy || ended || paused) return;
      const h = engine.findHint();
      if (h) view.hint(h);
    }, stageIndex < 3 ? 3500 : 6000); // 最初のステージは早めに教える
  }
  function clearHint() {
    clearTimeout(hintTimer);
    view.clearHint();
  }

  return {
    init,
    start,
    retry() { start(stageIndex); },
    quit() { gen++; ended = true; paused = false; busy = false; clearHint(); Music.setPaused(false); },
    get stageIndex() { return stageIndex; },
    get busy() { return busy; },
    get engine() { return engine; }, // テスト・デバッグ用
    setPaused(v) { paused = v; Music.setPaused(v); if (v) clearHint(); else resetHint(); },
  };
})();
