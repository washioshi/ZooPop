// ============================================================
//  パズルの中身（ルール）だけを扱うファイル。画面の処理は入っていない。
//  1手ごとに「何が起きたか」を steps（手順のリスト）として返し、
//  画面側（view.js / game.js）がそれを順番にアニメーションする。
//
//  マスの番号 k は  行 * 8 + 列  で表す（例：2行3列 → 19）
// ============================================================

// 再現できる乱数（同じ seed なら同じ結果になる。テストやAIの先読みに使う）
class Rng {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  pick(arr) { return arr[this.int(arr.length)]; }
}

const DIRS4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const rowOf = (k) => (k / SIZE) | 0;
const colOf = (k) => k % SIZE;
const inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

class Engine {
  // stage: stages.js の1ステージ分 / seed: 乱数の種（省略するとランダム）
  constructor(stage, seed) {
    this.stage = stage;
    this.rng = new Rng(seed == null ? (Math.random() * 4294967296) >>> 0 : seed);
    this.types = stage.types;
    this.moves = stage.moves;
    this.score = 0;
    this.nextId = 1;
    this.collected = [0, 0, 0, 0, 0, 0];
    this.keysCollected = 0;
    this.keysSpawned = 0;
    const keyGoal = stage.goals.find((g) => g.kind === "key");
    this.keyTotal = keyGoal ? keyGoal.count : 0;
    this.honeyBroken = false;
    this.status = "play";

    // 盤面を作る
    //  . ふつう  # 穴  r 岩  R かたい岩  v ツタ  h ハチミツ  k カギ
    this.cells = [];
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      for (let c = 0; c < SIZE; c++) {
        const ch = stage.layout[r][c];
        row.push({
          hole: ch === "#",
          rock: ch === "r" ? 1 : ch === "R" ? 2 : 0,
          honey: ch === "h",
          vine: ch === "v",
          piece: null,
        });
      }
      this.cells.push(row);
    }
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = this.cells[r][c];
        if (!this.isSlot(cell)) continue;
        cell.piece = stage.layout[r][c] === "k" ? this.newKey() : this.newPiece(this.safeType(r, c));
      }
    }
    if (!this.findHint()) this.shuffle();

    this.initial = { rock: this.count("rock"), vine: this.count("vine"), honey: this.count("honey") };
  }

  // ---------- 小さな道具 ----------
  newPiece(type, special = null) {
    return { id: this.nextId++, kind: "normal", type, special };
  }
  newKey() {
    this.keysSpawned++;
    return { id: this.nextId++, kind: "key", type: -2, special: null };
  }
  at(k) { return this.cells[rowOf(k)][colOf(k)]; }
  // ピースが入れるマスか（穴・岩・ハチミツは入れない）
  isSlot(cell) { return !cell.hole && !cell.rock && !cell.honey; }
  // 動かせるピースがあるか（ツタに絡まっていると動かせない）
  isMovable(cell) { return this.isSlot(cell) && cell.piece !== null && !cell.vine; }
  // 揃える判定に使う種類。揃わないもの（カギ・レインボー・空き）は -1
  matchType(r, c) {
    const p = this.cells[r][c].piece;
    return p && p.kind === "normal" && p.special !== "rainbow" ? p.type : -1;
  }
  count(what) {
    let n = 0;
    for (const row of this.cells) for (const cell of row) {
      if (what === "rock" && cell.rock) n++;
      if (what === "vine" && cell.vine) n++;
      if (what === "honey" && cell.honey) n++;
      if (what === "key" && cell.piece && cell.piece.kind === "key") n++;
    }
    return n;
  }

  // 置いても3つ揃わない種類を選ぶ（最初の盤面づくり用）
  safeType(r, c) {
    const banned = [];
    if (c >= 2) {
      const a = this.matchType(r, c - 1);
      if (a >= 0 && a === this.matchType(r, c - 2)) banned.push(a);
    }
    if (r >= 2) {
      const a = this.matchType(r - 1, c);
      if (a >= 0 && a === this.matchType(r - 2, c)) banned.push(a);
    }
    const choices = [];
    for (let t = 0; t < this.types; t++) if (!banned.includes(t)) choices.push(t);
    return this.rng.pick(choices);
  }

  // ---------- 揃っている場所を探す ----------
  // つながった並び（L字・T字も1つ）を「グループ」として返す
  findGroups() {
    const runs = [];
    for (let r = 0; r < SIZE; r++) {
      let c = 0;
      while (c < SIZE) {
        const t = this.matchType(r, c);
        let e = c + 1;
        if (t >= 0) {
          while (e < SIZE && this.matchType(r, e) === t) e++;
          if (e - c >= 3) {
            const cells = [];
            for (let x = c; x < e; x++) cells.push(r * SIZE + x);
            runs.push({ dir: "h", type: t, cells });
          }
        }
        c = e;
      }
    }
    for (let c = 0; c < SIZE; c++) {
      let r = 0;
      while (r < SIZE) {
        const t = this.matchType(r, c);
        let e = r + 1;
        if (t >= 0) {
          while (e < SIZE && this.matchType(e, c) === t) e++;
          if (e - r >= 3) {
            const cells = [];
            for (let y = r; y < e; y++) cells.push(y * SIZE + c);
            runs.push({ dir: "v", type: t, cells });
          }
        }
        r = e;
      }
    }
    if (!runs.length) return [];

    // 同じマスを共有する並びをまとめる
    const parent = runs.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const owner = new Map();
    runs.forEach((run, i) => {
      for (const k of run.cells) {
        if (owner.has(k)) parent[find(i)] = find(owner.get(k));
        else owner.set(k, i);
      }
    });
    const groups = new Map();
    runs.forEach((run, i) => {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, { type: run.type, runs: [], cells: new Set() });
      const g = groups.get(root);
      g.runs.push(run);
      for (const k of run.cells) g.cells.add(k);
    });
    return [...groups.values()];
  }

  // グループの形から特殊ピースを決める
  //  5つ並び → レインボー / L字・T字 → ばくだん / 4つ並び → やじるし
  specialOf(g) {
    let max = 0, dir = null, hasH = false, hasV = false;
    for (const run of g.runs) {
      if (run.cells.length > max) { max = run.cells.length; dir = run.dir; }
      if (run.dir === "h") hasH = true; else hasV = true;
    }
    if (max >= 5) return "rainbow";
    if (hasH && hasV) return "bomb";
    if (max === 4) return dir === "h" ? "v" : "h"; // 横に4つ → 縦1列を消す やじるし
    return null;
  }

  // 特殊ピースを置く場所：動かしたマス → L/T の角 → 並びの真ん中
  specialPos(g, preferred) {
    for (const k of preferred) if (g.cells.has(k)) return k;
    const inH = new Set();
    for (const run of g.runs) if (run.dir === "h") run.cells.forEach((k) => inH.add(k));
    for (const run of g.runs) if (run.dir === "v") for (const k of run.cells) if (inH.has(k)) return k;
    let best = g.runs[0];
    for (const run of g.runs) if (run.cells.length > best.cells.length) best = run;
    return best.cells[Math.floor(best.cells.length / 2)];
  }

  // 特殊ピースが発動したときに消える範囲
  areaOf(p, r, c) {
    const area = [];
    const add = (rr, cc) => { if (inBoard(rr, cc) && !this.cells[rr][cc].hole) area.push(rr * SIZE + cc); };
    if (p.special === "h") {
      for (let x = 0; x < SIZE; x++) add(r, x);
      return { area, effect: { kind: "line", dir: "h", r, c } };
    }
    if (p.special === "v") {
      for (let y = 0; y < SIZE; y++) add(y, c);
      return { area, effect: { kind: "line", dir: "v", r, c } };
    }
    if (p.special === "bomb") {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) add(r + dr, c + dc);
      return { area, effect: { kind: "bomb", r, c, rad: 1 } };
    }
    // レインボーが巻き込まれたとき：いちばん多い種類を全部消す
    const t = this.commonType();
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (t >= 0 && this.matchType(y, x) === t) area.push(y * SIZE + x);
    return { area, effect: { kind: "rainbow", r, c, targets: area.slice() } };
  }

  commonType() {
    const n = [0, 0, 0, 0, 0, 0];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const t = this.matchType(r, c);
      if (t >= 0) n[t]++;
    }
    let best = -1, bestN = 0;
    n.forEach((v, t) => { if (v > bestN) { bestN = v; best = t; } });
    return best;
  }

  // ---------- 消す処理（連鎖1回分） ----------
  // groups: 揃ったグループ / preferred: 特殊ピースを優先して置くマス
  // seed: 特殊ピース同士の入れ替えなど、最初から消す範囲がある場合
  resolve(groups, preferred, seed, combo) {
    seed = seed || {};
    const clear = new Set();     // 消すマス
    const triggered = new Set(); // 発動済みの特殊ピース
    const direct = new Set();    // 爆発が直撃したマス（岩・ハチミツにダメージ）
    const matchCells = new Set();
    const effects = (seed.effects || []).slice();
    const queue = (seed.triggers || []).slice();
    const created = [];

    const hit = (k) => {
      direct.add(k);
      const p = this.at(k).piece;
      if (p && p.kind !== "key") {
        clear.add(k);
        if (p.special && !triggered.has(k)) queue.push(k);
      }
    };

    for (const k of seed.consumed || []) { triggered.add(k); clear.add(k); }
    for (const k of seed.area || []) hit(k);

    for (const g of groups) {
      for (const k of g.cells) { clear.add(k); matchCells.add(k); }
      const sp = this.specialOf(g);
      if (sp) created.push({ k: this.specialPos(g, preferred), type: sp === "rainbow" ? -1 : g.type, special: sp });
    }
    for (const k of clear) {
      const p = this.at(k).piece;
      if (p && p.special && !triggered.has(k)) queue.push(k);
    }

    // 巻き込まれた特殊ピースを次々に発動
    while (queue.length) {
      const k = queue.shift();
      if (triggered.has(k)) continue;
      const p = this.at(k).piece;
      if (!p || !p.special) continue;
      triggered.add(k);
      clear.add(k);
      const { area, effect } = this.areaOf(p, rowOf(k), colOf(k));
      effects.push(effect);
      for (const a of area) hit(a);
    }

    // 岩・ハチミツへのダメージ：揃えたマスのとなり ＋ 爆発の直撃
    const blockHits = new Set();
    for (const k of matchCells) {
      const r = rowOf(k), c = colOf(k);
      for (const [dr, dc] of DIRS4) {
        const nr = r + dr, nc = c + dc;
        if (!inBoard(nr, nc)) continue;
        const cell = this.cells[nr][nc];
        if (cell.rock || cell.honey) blockHits.add(nr * SIZE + nc);
      }
    }
    for (const k of direct) {
      const cell = this.at(k);
      if (cell.rock || cell.honey) blockHits.add(k);
    }

    // 実際に消す
    const cleared = [];
    const vines = [];
    for (const k of clear) {
      const cell = this.at(k);
      const p = cell.piece;
      if (!p || p.kind === "key") continue;
      cleared.push({ k, id: p.id, type: p.type, special: p.special });
      if (p.type >= 0) this.collected[p.type]++;
      cell.piece = null;
      if (cell.vine) { cell.vine = false; vines.push(k); }
    }
    const blocks = [];
    for (const k of blockHits) {
      const cell = this.at(k);
      if (cell.rock) {
        cell.rock--;
        blocks.push({ k, kind: "rock", broken: cell.rock === 0 });
      } else if (cell.honey) {
        cell.honey = false;
        this.honeyBroken = true;
        blocks.push({ k, kind: "honey", broken: true });
      }
    }
    for (const cr of created) {
      const p = this.newPiece(cr.type, cr.special);
      this.at(cr.k).piece = p;
      cr.id = p.id;
    }

    const gain = Math.round(
      (cleared.length * SCORE.piece + created.length * SCORE.special + blocks.length * SCORE.block + vines.length * SCORE.vine) * combo
    );
    this.score += gain;
    return { t: "clear", cleared, created, effects, blocks, vines, combo, gain, snap: this.snapshot() };
  }

  // ---------- 落下と補充 ----------
  isSpawn(r, c) {
    for (let y = 0; y < r; y++) if (!this.cells[y][c].hole) return false;
    return true;
  }
  spawnRow(c) {
    for (let y = 0; y < SIZE; y++) if (!this.cells[y][c].hole) return y;
    return 0;
  }
  spawnPiece() {
    if (this.keyTotal && this.keysSpawned < this.keyTotal && this.count("key") < 2 && this.rng.next() < 0.5) {
      return this.newKey();
    }
    return this.newPiece(this.rng.int(this.types));
  }

  gravity() {
    const from = {}; // ピースid → 動き始めた位置（新しいピースは盤面の上から）
    const spawned = new Array(SIZE).fill(0);
    const move = (r1, c1, r2, c2) => {
      const p = this.cells[r1][c1].piece;
      if (!(p.id in from)) from[p.id] = [r1, c1];
      this.cells[r2][c2].piece = p;
      this.cells[r1][c1].piece = null;
    };
    let any = false;
    for (let guard = 0; guard < 500; guard++) {
      // まっすぐ下に落とす（下の行から順に）
      let changed = false;
      for (let r = SIZE - 1; r >= 0; r--) {
        for (let c = 0; c < SIZE; c++) {
          const cell = this.cells[r][c];
          if (!this.isSlot(cell) || cell.piece) continue;
          if (r > 0 && this.isMovable(this.cells[r - 1][c])) {
            move(r - 1, c, r, c);
            changed = true;
          } else if (this.isSpawn(r, c)) {
            const p = this.spawnPiece();
            cell.piece = p;
            from[p.id] = [this.spawnRow(c) - 1 - spawned[c]++, c];
            changed = true;
          }
        }
      }
      if (changed) { any = true; continue; }

      // まっすぐ埋まらない空き（岩やツタの下）は、ななめ上からすべり込む
      let moved = false;
      outer: for (let r = SIZE - 1; r >= 1; r--) {
        for (let c = 0; c < SIZE; c++) {
          const cell = this.cells[r][c];
          if (!this.isSlot(cell) || cell.piece) continue;
          const order = this.rng.next() < 0.5 ? [-1, 1] : [1, -1];
          for (const d of order) {
            const sc = c + d;
            if (sc < 0 || sc >= SIZE) continue;
            if (this.isMovable(this.cells[r - 1][sc])) {
              move(r - 1, sc, r, c);
              moved = true;
              break outer;
            }
          }
        }
      }
      if (!moved) break;
      any = true;
    }
    return any ? { t: "fall", from, snap: this.snapshot() } : null;
  }

  // カギが一番下（下が穴か盤面の外）に着いたら回収
  collectKeys() {
    const got = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const cell = this.cells[r][c];
      const p = cell.piece;
      if (p && p.kind === "key" && (r === SIZE - 1 || this.cells[r + 1][c].hole)) {
        got.push({ k: r * SIZE + c, id: p.id });
        cell.piece = null;
        this.keysCollected++;
      }
    }
    return got.length ? { t: "keys", got, snap: this.snapshot() } : null;
  }

  // 消す → 落ちる → また揃ったら消す…を止まるまで繰り返す
  cascade(groups, preferred, seed, steps) {
    let combo = 0;
    while (true) {
      combo++;
      steps.push(this.resolve(groups, preferred, seed, combo));
      preferred = [];
      seed = null;
      for (let i = 0; i < 20; i++) {
        const f = this.gravity();
        if (f) steps.push(f);
        const kk = this.collectKeys();
        if (kk) { steps.push(kk); continue; }
        break;
      }
      groups = this.findGroups();
      if (!groups.length || combo > 80) break;
    }
    return combo;
  }

  // ---------- 入れ替え（1手） ----------
  canSwap(r1, c1, r2, c2) {
    if (this.status !== "play") return false;
    if (!inBoard(r1, c1) || !inBoard(r2, c2)) return false;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return false;
    return this.isMovable(this.cells[r1][c1]) && this.isMovable(this.cells[r2][c2]);
  }

  swap(r1, c1, r2, c2) {
    const steps = [];
    if (!this.canSwap(r1, c1, r2, c2)) return { ok: false, steps };
    const A = this.cells[r1][c1], B = this.cells[r2][c2];
    const a = A.piece, b = B.piece;
    A.piece = b;
    B.piece = a;
    steps.push({ t: "swap", snap: this.snapshot() });
    const kS = r1 * SIZE + c1; // b が来たマス
    const kT = r2 * SIZE + c2; // a が来たマス（動かした先）

    let groups = [];
    const seed = this.comboSeed(a, kT, b, kS);
    if (!seed) {
      groups = this.findGroups();
      if (!groups.length) {
        A.piece = a;
        B.piece = b;
        steps.push({ t: "back", snap: this.snapshot() });
        return { ok: false, steps };
      }
    }
    this.moves--;
    this.honeyBroken = false;
    this.cascade(groups, [kT, kS], seed, steps);
    this.endTurn(steps);
    return { ok: true, steps, status: this.status };
  }

  // 特殊ピース同士・レインボーを入れ替えたときの効果
  comboSeed(a, ka, b, kb) {
    if (a.kind === "key" || b.kind === "key") return null;
    const ra = a.special === "rainbow", rb = b.special === "rainbow";
    const r = rowOf(ka), c = colOf(ka);

    if (ra && rb) { // レインボー×レインボー：全部消す
      const area = [];
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!this.cells[y][x].hole) area.push(y * SIZE + x);
      return { area, consumed: [ka, kb], effects: [{ kind: "rainbowAll", r, c }] };
    }
    if (ra || rb) {
      const kR = ra ? ka : kb;
      const other = ra ? b : a;
      const t = other.type;
      const targets = [];
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (this.matchType(y, x) === t) targets.push(y * SIZE + x);
      const effects = [{ kind: "rainbow", r: rowOf(kR), c: colOf(kR), targets }];
      if (!other.special) return { area: targets, consumed: [kR], effects };
      // レインボー×特殊：同じ種類が全部その特殊ピースになって発動
      for (const k of targets) {
        const p = this.at(k).piece;
        if (!p.special) p.special = other.special === "bomb" ? "bomb" : this.rng.next() < 0.5 ? "h" : "v";
      }
      return { triggers: targets, consumed: [kR], effects };
    }
    if (a.special && b.special) {
      const isLine = (s) => s === "h" || s === "v";
      const area = [];
      const effects = [];
      const add = (rr, cc) => { if (inBoard(rr, cc) && !this.cells[rr][cc].hole) area.push(rr * SIZE + cc); };
      if (isLine(a.special) && isLine(b.special)) { // 十字
        for (let i = 0; i < SIZE; i++) { add(r, i); add(i, c); }
        effects.push({ kind: "line", dir: "h", r, c }, { kind: "line", dir: "v", r, c });
      } else if (a.special === "bomb" && b.special === "bomb") { // 大爆発 5×5
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) add(r + dr, c + dc);
        effects.push({ kind: "bomb", r, c, rad: 2 });
      } else { // やじるし×ばくだん：太い十字
        for (let d = -1; d <= 1; d++) for (let i = 0; i < SIZE; i++) { add(r + d, i); add(i, c + d); }
        effects.push({ kind: "line", dir: "h", r, c, w: 3 }, { kind: "line", dir: "v", r, c, w: 3 });
      }
      return { area, consumed: [ka, kb], effects };
    }
    return null;
  }

  // ---------- 手番の終わり ----------
  endTurn(steps) {
    if (this.goalsDone()) { this.status = "win"; return; }
    if (!this.honeyBroken && this.count("honey") > 0) {
      const s = this.spreadHoney();
      if (s) steps.push(s);
    }
    if (this.moves <= 0) { this.status = "lose"; return; }
    this.status = "play";
    if (!this.findHint()) {
      this.shuffle();
      steps.push({ t: "shuffle", snap: this.snapshot() });
    }
  }

  // ハチミツ：その手で1つも壊さなかったら、となりに1マス広がる
  spreadHoney() {
    const cands = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (!this.cells[r][c].honey) continue;
      for (const [dr, dc] of DIRS4) {
        const nr = r + dr, nc = c + dc;
        if (!inBoard(nr, nc)) continue;
        const n = this.cells[nr][nc];
        if (this.isMovable(n) && n.piece.kind === "normal" && !n.piece.special) cands.push(nr * SIZE + nc);
      }
    }
    if (!cands.length) return null;
    const k = this.rng.pick(cands);
    const cell = this.at(k);
    cell.piece = null;
    cell.honey = true;
    return { t: "honey", k, snap: this.snapshot() };
  }

  // 動かせる手を1つ探す（ヒント・詰み判定用）
  findHint() {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (!inBoard(r2, c2)) continue;
        const A = this.cells[r][c], B = this.cells[r2][c2];
        if (!this.isMovable(A) || !this.isMovable(B)) continue;
        const a = A.piece, b = B.piece;
        if (a.kind !== "key" && b.kind !== "key" &&
            (a.special === "rainbow" || b.special === "rainbow" || (a.special && b.special))) {
          return [[r, c], [r2, c2]];
        }
        A.piece = b; B.piece = a;
        const ok = this.findGroups().length > 0;
        A.piece = a; B.piece = b;
        if (ok) return [[r, c], [r2, c2]];
      }
    }
    return null;
  }

  // 動かせる手がないときに並べ替える
  shuffle() {
    const ks = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const cell = this.cells[r][c];
      if (this.isMovable(cell) && cell.piece.kind === "normal" && !cell.piece.special) ks.push(r * SIZE + c);
    }
    const types = ks.map((k) => this.at(k).piece.type);
    for (let attempt = 0; attempt < 300; attempt++) {
      if (attempt < 150) {
        for (let i = types.length - 1; i > 0; i--) {
          const j = this.rng.int(i + 1);
          [types[i], types[j]] = [types[j], types[i]];
        }
      } else {
        for (let i = 0; i < types.length; i++) types[i] = this.rng.int(this.types);
      }
      ks.forEach((k, i) => { this.at(k).piece.type = types[i]; });
      if (!this.findGroups().length && this.findHint()) return true;
    }
    return false;
  }

  // ---------- クリア後のボーナスタイム：残り手数がやじるしになって発動 ----------
  bonus() {
    const steps = [];
    const n = Math.min(this.moves, 15);
    if (n > 0) {
      const cand = [];
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        const p = this.cells[r][c].piece;
        if (p && p.kind === "normal" && !p.special) cand.push(r * SIZE + c);
      }
      for (let i = cand.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        [cand[i], cand[j]] = [cand[j], cand[i]];
      }
      const pick = cand.slice(0, n);
      for (const k of pick) this.at(k).piece.special = this.rng.next() < 0.5 ? "h" : "v";
      this.score += this.moves * 100;
      this.moves = 0;
      steps.push({ t: "bonus", cells: pick, snap: this.snapshot() });
      this.cascade([], [], { triggers: pick }, steps);
    }
    // 盤面に残っている特殊ピースも全部発動
    for (let i = 0; i < 6; i++) {
      const sp = [];
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        const p = this.cells[r][c].piece;
        if (p && p.special) sp.push(r * SIZE + c);
      }
      if (!sp.length) break;
      this.cascade([], [], { triggers: sp }, steps);
    }
    return steps;
  }

  // ---------- 目標 ----------
  goalState() {
    return this.stage.goals.map((g) => {
      let remaining = 0;
      switch (g.kind) {
        case "collect": remaining = g.count - this.collected[g.type]; break;
        case "score":   remaining = g.count - this.score; break;
        case "key":     remaining = g.count - this.keysCollected; break;
        case "rock":    remaining = this.count("rock"); break;
        case "vine":    remaining = this.count("vine"); break;
        case "honey":   remaining = this.count("honey"); break;
      }
      remaining = Math.max(0, remaining);
      return { kind: g.kind, type: g.type, count: g.count, remaining, done: remaining === 0 };
    });
  }
  goalsDone() { return this.goalState().every((g) => g.done); }

  starsFor(score) {
    const s = this.stage.stars;
    return score >= s[1] ? 3 : score >= s[0] ? 2 : 1;
  }

  // ---------- 盤面のコピー ----------
  snapshot() {
    return this.cells.map((row) => row.map((c) => ({
      hole: c.hole, rock: c.rock, honey: c.honey, vine: c.vine,
      piece: c.piece ? { id: c.piece.id, kind: c.piece.kind, type: c.piece.type, special: c.piece.special } : null,
    })));
  }
  clone() {
    const e = Object.create(Engine.prototype);
    Object.assign(e, this);
    e.rng = new Rng(0);
    e.rng.s = this.rng.s;
    e.cells = this.snapshot();
    e.collected = this.collected.slice();
    return e;
  }
}
