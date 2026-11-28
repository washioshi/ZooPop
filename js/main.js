// ============================================================
//  画面の切り替え・ポップアップ（ステージ説明・結果・ポーズ・設定）
// ============================================================

const App = (() => {
  const $ = (id) => document.getElementById(id);
  let current = "title";
  let dismiss = null; // ポップアップの外側・戻るボタンで閉じるときの動き（null = 閉じない）

  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    current = id;
    Music.play(id === "game" ? "game" : "map");
  }

  // ---------- ポップアップ ----------
  function openModal(html, bind, onDismiss = null) {
    dismiss = onDismiss;
    const card = $("modal-card");
    card.innerHTML = html;
    $("modal").classList.remove("hidden");
    card.classList.remove("pop-in");
    void card.offsetWidth;
    card.classList.add("pop-in");
    if (bind) bind(card);
  }
  function closeModal() {
    $("modal").classList.add("hidden");
    dismiss = null;
  }
  const modalOpen = () => !$("modal").classList.contains("hidden");
  function on(card, sel, fn) {
    const el = card.querySelector(sel);
    if (el) el.addEventListener("click", () => { Sound.button(); fn(); });
  }

  function goalIconSrc(g) {
    return { collect: g.type != null ? CHARS[g.type].img : "", rock: IMG.rock, vine: IMG.vineIcon, honey: IMG.honey, key: IMG.chest }[g.kind];
  }
  function goalsList(goals) {
    return goals.map((g) => {
      const src = goalIconSrc(g);
      const pic = src ? `<img src="${src}" alt="">` : `<span class="score-ico">★</span>`;
      const n = g.kind === "score" ? g.remaining.toLocaleString() : g.remaining;
      return `<div class="goal${g.kind === "score" ? " wide" : ""}">${pic}<span class="cnt">${n}</span></div>`;
    }).join("");
  }
  function starsHTML(n, cls = "") {
    return `<div class="stars ${cls}">${[1, 2, 3].map((s) => `<i class="${n >= s ? "on" : ""}">★</i>`).join("")}</div>`;
  }
  function introHTML(intro) {
    if (!intro) return "";
    let pic;
    if (intro.special) {
      const badge = intro.special === "bomb"
        ? `<img class="badge bombmark" src="${IMG.bomb}" alt="">`
        : `<div class="badge arrows"><div class="arrow a1"></div><div class="arrow a2"></div></div>`;
      pic = `<div class="demo-piece"><div class="inner sp-${intro.special}"><img class="face" src="${CHARS[2].img}" alt="">${badge}</div></div>`;
    } else {
      pic = `<img class="intro-ico${intro.hard ? " hard" : ""}" src="${intro.icon}" alt="">`;
    }
    return `<div class="intro">${pic}<div><b>${intro.title}</b><p>${intro.text}</p></div></div>`;
  }

  // 数字を0から少しずつ増やして見せる
  function countUp(el, to, ms) {
    if (!el) return;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.max(0, Math.min(1, (now - t0) / ms));
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = "0";
    requestAnimationFrame(step);
    setTimeout(() => { el.textContent = to.toLocaleString(); }, ms + 100); // 念のため最後は必ず正しい数に
  }

  // ---------- ステージ開始前 ----------
  function stageModal(i) {
    const st = STAGES[i];
    const goals = new Engine(st, 1).goalState();
    const best = Save.best(i);
    openModal(`
      <h2>ステージ ${i + 1}</h2>
      ${starsHTML(Save.stars(i))}
      <div class="modal-label">もくひょう</div>
      <div class="goal-list">${goalsList(goals)}</div>
      <div class="moves-info">手数 <b>${st.moves}</b> 回</div>
      ${introHTML(st.intro)}
      ${best ? `<div class="best">ハイスコア ${best.toLocaleString()}</div>` : ""}
      <div class="btn-row">
        <button class="btn gray" data-a="close">もどる</button>
        <button class="btn green" data-a="play">スタート</button>
      </div>`, (card) => {
      on(card, "[data-a=close]", closeModal);
      on(card, "[data-a=play]", () => { closeModal(); startStage(i); });
    }, closeModal);
  }

  function startStage(i) {
    show("game");
    Game.start(i);
  }

  // unlock: いま開いたばかりのステージ番号（マップで演出する）
  function toMap(focus, unlock = null) {
    show("map");
    StageMap.render(unlock);
    if (focus != null) StageMap.scrollTo(focus);
    else StageMap.scrollToCurrent();
  }

  // ---------- 結果 ----------
  function showResult(r) {
    if (r.win) {
      const last = r.stage >= STAGES.length - 1;
      const unlock = r.firstClear && !last ? r.stage + 1 : null;
      openModal(`
        <h2 class="win-title">${last ? "ぜんぶクリア！" : "ステージクリア！"}</h2>
        ${starsHTML(0, "big")}
        <div class="result-score">0</div>
        ${r.isBest ? `<div class="new-best">ハイスコア更新！</div>` : ""}
        ${last ? `<p class="congrats">50ステージ ぜんぶクリア！<br>おめでとう！</p>` : ""}
        <div class="btn-row">
          <button class="btn gray" data-a="map">マップ</button>
          <button class="btn orange" data-a="retry">もう一回</button>
          ${last ? "" : `<button class="btn green" data-a="next">つぎへ</button>`}
        </div>`, (card) => {
        on(card, "[data-a=map]", () => { closeModal(); toMap(Math.min(r.stage + 1, STAGES.length - 1), unlock); });
        on(card, "[data-a=retry]", () => { closeModal(); Game.retry(); });
        on(card, "[data-a=next]", () => { closeModal(); toMap(r.stage + 1); stageModal(r.stage + 1); });
        countUp(card.querySelector(".result-score"), r.score, 900);
        const stars = card.querySelectorAll(".stars i");
        for (let s = 0; s < r.stars; s++) {
          setTimeout(() => {
            stars[s].classList.add("on", "pop");
            Sound.star(s);
            Haptics.vibe(15);
          }, 350 + s * 380);
        }
      });
    } else {
      openModal(`
        <h2 class="lose-title">ざんねん…</h2>
        <p class="sub">のこりの もくひょう</p>
        <div class="goal-list">${goalsList(r.goals.filter((g) => !g.done))}</div>
        <div class="btn-row">
          <button class="btn gray" data-a="map">マップ</button>
          <button class="btn green" data-a="retry">もう一回</button>
        </div>`, (card) => {
        on(card, "[data-a=map]", () => { closeModal(); toMap(r.stage); });
        on(card, "[data-a=retry]", () => { closeModal(); Game.retry(); });
      });
    }
  }

  // ---------- 音楽・効果音・振動の切り替え ----------
  function togglesHTML() {
    return `<div class="toggles">
      <button class="toggle ${Save.music ? "on" : ""}" data-t="music">🎵 おんがく</button>
      <button class="toggle ${Save.sound ? "on" : ""}" data-t="sound">🔊 こうかおん</button>
      <button class="toggle ${Save.vibe ? "on" : ""}" data-t="vibe">📳 しんどう</button>
    </div>`;
  }
  function bindToggles(card) {
    card.querySelectorAll(".toggle").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.t === "music") {
          Save.music = !Save.music;
          Music.enabled = Save.music;
          b.classList.toggle("on", Save.music);
        } else if (b.dataset.t === "sound") {
          Save.sound = !Save.sound;
          Sound.enabled = Save.sound;
          b.classList.toggle("on", Save.sound);
        } else {
          Save.vibe = !Save.vibe;
          Haptics.enabled = Save.vibe;
          b.classList.toggle("on", Save.vibe);
          Haptics.vibe(30);
        }
        Sound.button();
      });
    });
  }

  function pauseMenu() {
    Game.setPaused(true);
    const resume = () => { closeModal(); Game.setPaused(false); };
    openModal(`
      <h2>ポーズ</h2>
      ${togglesHTML()}
      <div class="btn-col">
        <button class="btn green" data-a="resume">つづける</button>
        <button class="btn orange" data-a="retry">やりなおす</button>
        <button class="btn gray" data-a="map">マップにもどる</button>
      </div>`, (card) => {
      bindToggles(card);
      on(card, "[data-a=resume]", resume);
      on(card, "[data-a=retry]", () => { closeModal(); Game.retry(); });
      on(card, "[data-a=map]", () => { closeModal(); Game.quit(); toMap(Game.stageIndex); });
    }, resume);
  }

  function settings() {
    openModal(`
      <h2>せってい</h2>
      ${togglesHTML()}
      <div class="btn-col">
        <button class="btn green" data-a="howto">あそびかた</button>
        <button class="btn gray" data-a="reset">データをけす</button>
        <button class="btn orange" data-a="close">とじる</button>
      </div>`, (card) => {
      bindToggles(card);
      on(card, "[data-a=close]", closeModal);
      on(card, "[data-a=howto]", howto);
      on(card, "[data-a=reset]", () => {
        openModal(`
          <h2>データをけす？</h2>
          <p class="sub">星とハイスコアが ぜんぶ消えます。<br>もとに もどせません。</p>
          <div class="btn-row">
            <button class="btn gray" data-a="no">やめる</button>
            <button class="btn orange" data-a="yes">けす</button>
          </div>`, (c2) => {
          on(c2, "[data-a=no]", settings);
          on(c2, "[data-a=yes]", () => { Save.reset(); closeModal(); toMap(0); });
        }, settings);
      });
    }, closeModal);
  }

  function howto() {
    openModal(`
      <h2>あそびかた</h2>
      <div class="howto">
        ${introHTML(INTRO.basic)}
        ${introHTML(INTRO.line)}
        ${introHTML(INTRO.bomb)}
        ${introHTML(INTRO.rainbow)}
      </div>
      <div class="btn-row"><button class="btn green" data-a="ok">OK</button></div>`, (card) => {
      on(card, "[data-a=ok]", settings);
    }, settings);
  }

  // スマホの「戻る」ボタンの動き。何かしたら true（false ならアプリを閉じてよい）
  function back() {
    if (modalOpen()) {
      if (dismiss) { Sound.button(); dismiss(); }
      return true;
    }
    if (current === "game") {
      if (!Game.busy) pauseMenu();
      return true;
    }
    if (current === "map") { Sound.button(); show("title"); return true; }
    return false;
  }

  // ---------- はじめに1回だけ ----------
  function init() {
    Sound.enabled = Save.sound;
    Music.enabled = Save.music;
    Haptics.enabled = Save.vibe;
    Music.play("map"); // 最初のタップから流れ始める
    Game.init();

    const chars = $("title-chars");
    CHARS.forEach((ch, i) => {
      const im = img(ch.img, "", chars);
      im.style.animationDelay = i * 0.12 + "s";
    });

    $("btn-start").addEventListener("click", () => { Sound.unlock(); Sound.button(); toMap(); });
    $("btn-map-back").addEventListener("click", () => { Sound.button(); show("title"); });
    $("btn-settings").addEventListener("click", () => { Sound.unlock(); Sound.button(); settings(); });
    $("btn-pause").addEventListener("click", () => { Sound.unlock(); Sound.button(); pauseMenu(); });
    document.addEventListener("pointerdown", () => Sound.unlock());
    document.addEventListener("gesturestart", (e) => e.preventDefault()); // iPhone のピンチ拡大を防ぐ
    window.addEventListener("resize", () => {
      if (current !== "map") return;
      const sc = $("map-scroll");
      const top = sc.scrollTop;
      StageMap.render();
      sc.scrollTop = top;
    });

    // ポップアップの外側をタップしたら閉じる
    $("modal").addEventListener("click", (e) => {
      if (e.target === $("modal") && dismiss) { Sound.button(); dismiss(); }
    });

    // スマホの「戻る」ボタンでアプリが閉じないように、履歴を1つ足しておく
    history.replaceState({ base: true }, "");
    history.pushState({ app: true }, "");
    window.addEventListener("popstate", () => {
      if (!back()) { history.back(); return; } // タイトル画面なら本当に閉じる
      history.pushState({ app: true }, "");
    });

    // ホーム画面に追加したときにオフラインでも遊べるように（http/https で公開したときだけ）
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }

    // 開発用：URLの最後に #stage=12 と付けると、そのステージから始まる
    const m = location.hash.match(/stage=(\d+)/);
    if (m) startStage(Math.max(0, Math.min(STAGES.length - 1, Number(m[1]) - 1)));
    else if (location.hash === "#map") toMap();
  }

  return { init, show, stageModal, showResult, toMap };
})();

App.init();
