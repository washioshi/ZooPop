// ============================================================
//  盤面の表示とアニメーション
//  engine.js が返した盤面のコピー（snapshot）と見比べて、
//  ピースを動かしたり、消したり、新しく出したりする。
// ============================================================

const CELL = 100 / SIZE; // 1マスの大きさ（盤面に対する %）

function div(cls, parent) {
  const d = document.createElement("div");
  if (cls) d.className = cls;
  if (parent) parent.appendChild(d);
  return d;
}
function img(src, cls, parent) {
  const i = new Image();
  if (src) i.src = src;
  i.alt = "";
  i.draggable = false;
  if (cls) i.className = cls;
  if (parent) parent.appendChild(i);
  return i;
}

class BoardView {
  constructor(el) {
    this.el = el;
    el.innerHTML = "";
    this.tileLayer = div("layer tiles", el);
    this.blockLayer = div("layer blocks", el);
    this.pieceLayer = div("layer pieces", el);
    this.vineLayer = div("layer vines", el);
    this.fxLayer = div("layer fx", el);
    this.uiLayer = div("layer ui", el);
    this.pieceEls = new Map(); // ピースid → 要素
    this.blockEls = new Map(); // マス番号 → 岩・ハチミツの要素
    this.vineEls = new Map();  // マス番号 → ツタの要素
    this.selEl = div("select-ring", this.uiLayer);
    this.selEl.style.display = "none";
  }

  // ステージ開始時に盤面を作り直す
  setup(snap) {
    this.tileLayer.innerHTML = "";
    this.blockLayer.innerHTML = "";
    this.pieceLayer.innerHTML = "";
    this.vineLayer.innerHTML = "";
    this.fxLayer.innerHTML = "";
    this.pieceEls.clear();
    this.blockEls.clear();
    this.vineEls.clear();
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (snap[r][c].hole) continue;
        const t = div("tile" + ((r + c) % 2 ? " alt" : ""), this.tileLayer);
        this.cellBox(t, r, c);
      }
    }
    this.sync(snap, { instant: true });
  }

  cellBox(el, r, c, w = 1, h = 1) {
    el.style.left = c * CELL + "%";
    el.style.top = r * CELL + "%";
    el.style.width = w * CELL + "%";
    el.style.height = h * CELL + "%";
  }

  place(d, r, c, dur) {
    d.style.transitionDuration = dur + "ms";
    d.style.transform = `translate(${c * 100}%, ${r * 100}%)`;
    d._r = r;
    d._c = c;
  }

  // ---------- ピース ----------
  makePiece(p) {
    const d = div("piece");
    d.inner = div("inner", d);
    img("", "face", d.inner);
    this.decorate(d, p);
    return d;
  }

  // 見た目（キャラ・特殊ピース）を合わせる。変わったら true
  decorate(d, p) {
    const key = `${p.kind}:${p.type}:${p.special}`;
    if (d.dataset.key === key) return false;
    const first = !d.dataset.key;
    d.dataset.key = key;
    const inner = d.inner;
    inner.querySelectorAll(".badge").forEach((b) => b.remove());
    inner.firstChild.src = p.kind === "key" ? IMG.key : p.special === "rainbow" ? IMG.rainbow : CHARS[p.type].img;
    inner.classList.remove("key", "sp-h", "sp-v", "sp-bomb", "sp-rainbow");
    if (p.kind === "key") inner.classList.add("key");
    if (p.special) {
      inner.classList.add("sp-" + p.special);
      if (p.special === "h" || p.special === "v") {
        const b = div("badge arrows", inner);
        div("arrow a1", b);
        div("arrow a2", b);
      }
      if (p.special === "bomb") img(IMG.bomb, "badge bombmark", inner);
    }
    if (!first) this.restartAnim(inner, "morph");
    return true;
  }

  restartAnim(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // 盤面のコピーに合わせて表示を更新。動きにかかる時間（ミリ秒）を返す
  //  opt.from: 新しいピースの出発位置 / opt.dur: 移動時間 / opt.removeClass: 消え方
  sync(snap, opt = {}) {
    const seen = new Set();
    const moves = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const p = snap[r][c].piece;
        if (!p) continue;
        seen.add(p.id);
        let d = this.pieceEls.get(p.id);
        if (!d) {
          d = this.makePiece(p);
          this.pieceLayer.appendChild(d);
          this.pieceEls.set(p.id, d);
          const f = opt.from && opt.from[p.id];
          if (f) {
            this.place(d, f[0], f[1], 0);
          } else {
            this.place(d, r, c, 0);
            if (!opt.instant) d.inner.classList.add("appear");
            continue;
          }
        } else {
          this.decorate(d, p);
        }
        if (d._r !== r || d._c !== c) moves.push([d, r, c]);
      }
    }

    let maxDur = 0;
    if (moves.length) {
      void this.pieceLayer.offsetWidth; // 出発位置を確定させてから動かす
      for (const [d, r, c] of moves) {
        const dist = Math.hypot(r - d._r, c - d._c);
        const dur = opt.dur || Math.round(Math.min(620, 130 + 80 * dist));
        maxDur = Math.max(maxDur, dur);
        d.style.transitionTimingFunction = opt.ease || "cubic-bezier(.5,0,.6,1.18)";
        this.place(d, r, c, dur);
      }
    }

    for (const [id, d] of this.pieceEls) {
      if (seen.has(id)) continue;
      this.pieceEls.delete(id);
      d.inner.classList.add(opt.removeClass || "pop");
      setTimeout(() => d.remove(), 500);
    }

    this.syncBlocks(snap, opt);
    return maxDur;
  }

  // ---------- 岩・ハチミツ・ツタ ----------
  syncBlocks(snap, opt) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const k = r * SIZE + c;
        const cell = snap[r][c];
        const want = cell.rock ? "rock" + cell.rock : cell.honey ? "honey" : null;
        let el = this.blockEls.get(k);

        if (el && el.dataset.kind !== want) {
          if (el.dataset.kind === "rock2" && want === "rock1") {
            el.dataset.kind = want;
            el.classList.remove("hard");
            this.restartAnim(el, "crack");
          } else {
            el.classList.add("break");
            const dead = el;
            setTimeout(() => dead.remove(), 450);
            this.blockEls.delete(k);
            el = null;
          }
        }
        if (!el && want) {
          el = div("block " + (cell.honey ? "honey" : "rock") + (cell.rock === 2 ? " hard" : ""), this.blockLayer);
          el.dataset.kind = want;
          img(cell.honey ? IMG.honey : IMG.rock, "", el);
          this.cellBox(el, r, c);
          if (!opt.instant) el.classList.add("grow");
          this.blockEls.set(k, el);
        }

        let v = this.vineEls.get(k);
        if (cell.vine && !v) {
          v = div("vine", this.vineLayer);
          img(IMG.vine, "", v);
          this.cellBox(v, r, c);
          this.vineEls.set(k, v);
        } else if (!cell.vine && v) {
          v.classList.add("snap");
          setTimeout(() => v.remove(), 450);
          this.vineEls.delete(k);
        }
      }
    }
  }

  // ---------- 選択・ヒント ----------
  select(r, c) {
    if (r == null) { this.selEl.style.display = "none"; return; }
    this.cellBox(this.selEl, r, c);
    this.selEl.style.display = "block";
  }

  pieceAt(r, c) {
    for (const d of this.pieceEls.values()) if (d._r === r && d._c === c) return d;
    return null;
  }

  hint(cells) {
    this.clearHint();
    for (const [r, c] of cells) {
      const d = this.pieceAt(r, c);
      if (d) d.inner.classList.add("hint");
    }
  }
  clearHint() {
    for (const d of this.pieceEls.values()) d.inner.classList.remove("hint");
  }

  // ---------- 演出 ----------
  fx(cls, r, c, w, h, life) {
    const d = div(cls, this.fxLayer);
    this.cellBox(d, r, c, w, h);
    setTimeout(() => d.remove(), life);
    return d;
  }

  beam(r, c, dir, w = 1) {
    const off = (w - 1) / 2;
    if (dir === "h") this.fx("beam h", r - off, 0, SIZE, w, 600);
    else this.fx("beam v", 0, c - off, w, SIZE, 600);
  }

  blast(r, c, rad) {
    const d = this.fx("blast", r - rad, c - rad, rad * 2 + 1, rad * 2 + 1, 800);
    img(IMG.bomb, "boom", d);
    this.shake();
  }

  rainbowBurst(r, c, targets) {
    const d = this.fx("rainbow-burst", r - 1, c - 1, 3, 3, 900);
    img(IMG.rainbow, "", d);
    targets.forEach((k, i) => {
      const s = this.fx("spark", Math.floor(k / SIZE), k % SIZE, 1, 1, 700 + i * 12);
      s.style.animationDelay = i * 12 + "ms";
    });
  }

  flash() {
    this.fx("flash", 0, 0, SIZE, SIZE, 700);
    this.shake();
  }

  // 消えたピースから飛び散る粒
  particles(list) {
    let n = 0;
    for (const it of list) {
      if (n > 48) break;
      for (let j = 0; j < 4; j++, n++) {
        const p = div("particle", this.fxLayer);
        p.style.left = (it.c + 0.5) * CELL + "%";
        p.style.top = (it.r + 0.5) * CELL + "%";
        p.style.background = it.color;
        const a = Math.random() * Math.PI * 2;
        const dist = 25 + Math.random() * 45;
        p.style.setProperty("--dx", Math.cos(a) * dist + "px");
        p.style.setProperty("--dy", Math.sin(a) * dist + "px");
        setTimeout(() => p.remove(), 750);
      }
    }
  }

  popup(r, c, text, cls = "") {
    const d = this.fx("popup " + cls, r, c - 1, 3, 1, 1000);
    d.textContent = text;
  }

  banner(text, cls = "") {
    const d = div("banner " + cls, this.fxLayer);
    d.textContent = text;
    setTimeout(() => d.remove(), 1300);
  }

  shake() {
    this.restartAnim(this.el, "shake");
  }
}
