// ============================================================
//  ステージデータ
//
//  盤面の記号：
//    .  ふつうのマス      #  穴（マスなし）
//    r  岩                R  かたい岩（2回で壊れる）
//    v  ツタ（ピースが動かせない）
//    h  ハチミツ（壊さないと広がる）
//    k  カギ（一番下まで落とすと宝箱が開く）
//
//  ステージは「形」＋「下の障害物」＋「中のギミック」を重ねて作る。
//  自分で作りたいときは layout に8行の文字列を直接書いてもOK。
// ============================================================

const PATTERNS = {
  // ---- 盤面の形 ----
  full: [
    "........", "........", "........", "........",
    "........", "........", "........", "........"],
  corners: [
    "#......#", "........", "........", "........",
    "........", "........", "........", "#......#"],
  diamond: [
    "##....##", "#......#", "........", "........",
    "........", "........", "#......#", "##....##"],
  funnel: [
    "........", "........", "........", "........",
    "........", "#......#", "##....##", "###..###"],
  tower: [
    "##....##", "##....##", "#......#", "........",
    "........", "........", "........", "........"],
  vase: [
    "#......#", "........", "........", "........",
    "........", "........", "#......#", "##....##"],
  hourglass: [
    "........", "........", "#......#", "##....##",
    "##....##", "###..###", "###..###", "###..###"],

  // ---- 下にたまる障害物 ----
  rockSides: [
    "........", "........", "........", "........",
    "........", "r......r", "rr....rr", "rrr..rrr"],
  rockHill: [
    "........", "........", "........", "........",
    "........", "...rr...", "..rrrr..", ".rrrrrr."],
  rockFloor: [
    "........", "........", "........", "........",
    "........", "........", "r.r..r.r", "rrrrrrrr"],
  hardCore: [
    "........", "........", "........", "........",
    "........", "........", "..RRRR..", "..RRRR.."],
  hardSides: [
    "........", "........", "........", "........",
    "........", "........", "RR....RR", "RR....RR"],
  honeyHill: [
    "........", "........", "........", "........",
    "........", "...hh...", "..hhhh..", ".hhhhhh."],
  honeySides: [
    "........", "........", "........", "........",
    "........", "h......h", "hh....hh", "hhh..hhh"],
  honeyFloor: [
    "........", "........", "........", "........",
    "........", "........", "h.h..h.h", "hhhhhhhh"],
  mixHill: [
    "........", "........", "........", "........",
    "........", "...hh...", "..rhhr..", ".rrhhrr."],

  // ---- 盤面の中のギミック ----
  rockDots: [
    "........", "........", "..r..r..", "........",
    "..r..r..", "........", "........", "........"],
  hardDots: [
    "........", "........", ".R....R.", "........",
    "...RR...", "........", "........", "........"],
  vinePairs: [
    "........", "........", ".vv..vv.", "........",
    "........", ".vv..vv.", "........", "........"],
  vineX: [
    "........", ".v....v.", "..v..v..", "...vv...",
    "...vv...", "..v..v..", ".v....v.", "........"],
  vineChecker: [
    "........", "........", "v.v.v.v.", ".v.v.v.v",
    "v.v.v.v.", ".v.v.v.v", "........", "........"],
  vineCols: [
    "........", "........", ".v....v.", ".v....v.",
    ".v....v.", ".v....v.", "........", "........"],
};

// パターンを重ねて盤面を作る（先に書いたものが優先）
function composeLayout(parts) {
  const out = [];
  for (let r = 0; r < 8; r++) out.push(".".repeat(8).split(""));
  for (const part of parts) {
    const pat = typeof part === "string" ? PATTERNS[part] : part;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const ch = pat[r][c];
      if (ch !== "." && out[r][c] === ".") out[r][c] = ch;
    }
  }
  return out.map((row) => row.join(""));
}

// 最初のカギを上の方に置く
function placeKeys(layout, n) {
  const rows = layout.map((r) => r.split(""));
  let placed = 0;
  for (const c of [1, 6, 3, 4, 2, 5, 0, 7]) {
    if (placed >= n) break;
    for (let r = 0; r < 8; r++) {
      if (rows[r][c] === "#") continue;
      if (rows[r][c] === ".") { rows[r][c] = "k"; placed++; }
      break;
    }
  }
  return rows.map((r) => r.join(""));
}

const C = (type, count) => ({ kind: "collect", type, count }); // どうぶつを集める
const SCORE_GOAL = (count) => ({ kind: "score", count });     // スコア

// ステージを作る
//  moves: 手数 / types: どうぶつの種類 / parts: 盤面パターン / keys: カギの数
//  goals: 追加の目標 / stars: [★2のスコア, ★3のスコア] / intro: はじめての説明
function S(o) {
  let layout = o.layout || composeLayout(o.parts || ["full"]);
  if (o.keys) layout = placeKeys(layout, Math.min(2, o.keys));
  const text = layout.join("");
  const goals = [];
  if (/[rR]/.test(text)) goals.push({ kind: "rock" });
  if (/v/.test(text)) goals.push({ kind: "vine" });
  if (/h/.test(text)) goals.push({ kind: "honey" });
  if (o.keys) goals.push({ kind: "key", count: o.keys });
  goals.push(...(o.goals || []));
  return {
    moves: o.moves,
    types: o.types || 5,
    layout,
    goals,
    stars: o.stars || [3000, 6000],
    intro: o.intro || null,
  };
}

// エリア（マップの区切り）
const AREAS = [
  { name: "はじまりの森", from: 0,  ground: "#8fd16f" },
  { name: "ツタの小道",   from: 10, ground: "#6fbf6a" },
  { name: "ハチミツ谷",   from: 20, ground: "#c9c96a" },
  { name: "いわやま",     from: 30, ground: "#a9b98a" },
  { name: "ひみつの花畑", from: 40, ground: "#d9a7c7" },
];

const INTRO = {
  basic:   { title: "あそびかた", text: "となりのどうぶつと入れかえて、同じどうぶつを3つ以上ならべると消えるよ！", icon: "assets/fox.png" },
  line:    { title: "やじるし", text: "4つならべると「やじるし」ができる！ 消すと1列まるごと消えるよ。", special: "v" },
  bomb:    { title: "ばくだん", text: "L字やT字にならべると「ばくだん」！ まわりをドカンと消すよ。", special: "bomb" },
  rainbow: { title: "レインボー", text: "5つならべると「レインボー」！ 入れかえた どうぶつを全部消すよ。特殊ピース同士を入れかえると…？", icon: "assets/rainbow.png" },
  rock:    { title: "岩", text: "岩のとなりで どうぶつを消すと こわれるよ。全部こわそう！", icon: "assets/rock.png" },
  hard:    { title: "かたい岩", text: "色のこい岩は 2回あてないと こわれない。特殊ピースが便利！", icon: "assets/rock.png", hard: true },
  vine:    { title: "ツタ", text: "ツタにからまれた どうぶつは 動かせない。ならべて消すと ツタがとれるよ。", icon: "assets/vine.png" },
  key:     { title: "カギと宝箱", text: "カギを いちばん下まで おとすと 宝箱が開くよ！ 下の どうぶつを消そう。", icon: "assets/key.png" },
  honey:   { title: "ハチミツ", text: "となりで消すと とれる。でも1回も こわさなかった手番は 広がっちゃう！", icon: "assets/honey.png" },
  six:     { title: "6しゅるい", text: "ここから クマが仲間入り。どうぶつが6種類になって むずかしくなるよ！", icon: "assets/bear.png" },
};

const STAGES = [
  // ---- はじまりの森 (1〜10) ----
  S({ moves: 20, types: 4, goals: [C(2, 25)], intro: INTRO.basic }),
  S({ moves: 20, types: 4, goals: [C(0, 25), C(3, 25)] }),
  S({ moves: 12, parts: ["corners"], goals: [SCORE_GOAL(8000)], intro: INTRO.line }),
  S({ moves: 15, parts: ["diamond"], goals: [C(3, 25), C(1, 25)], intro: INTRO.bomb }),
  S({ moves: 16, goals: [C(0, 30), C(2, 30), C(4, 30)], intro: INTRO.rainbow }),
  S({ moves: 20, parts: ["full", "rockSides"], intro: INTRO.rock }),
  S({ moves: 16, parts: ["full", "rockHill", "rockDots"], goals: [C(2, 20)] }),
  S({ moves: 20, parts: ["full", "hardCore"], intro: INTRO.hard }),
  S({ moves: 18, parts: ["funnel", "rockHill"], goals: [C(1, 22)] }),
  S({ moves: 15, parts: ["diamond", "rockFloor", "rockDots"], goals: [C(4, 25)] }),

  // ---- ツタの小道 (11〜20) ----
  S({ moves: 14, parts: ["full", "vinePairs"], intro: INTRO.vine }),
  S({ moves: 14, parts: ["full", "vineX"], goals: [C(2, 20)] }),
  S({ moves: 21, parts: ["corners", "vineChecker"] }),
  S({ moves: 18, parts: ["full", "rockSides", "vinePairs"] }),
  S({ moves: 20, parts: ["diamond", "hardDots", "vineCols"] }),
  S({ moves: 17, keys: 2, intro: INTRO.key }),
  S({ moves: 20, parts: ["vase"], keys: 3, goals: [C(3, 20)] }),
  S({ moves: 25, parts: ["full", "rockSides"], keys: 3 }),
  S({ moves: 24, parts: ["full", "vineCols"], keys: 3 }),
  S({ moves: 25, parts: ["hourglass", "rockDots"], keys: 3 }),

  // ---- ハチミツ谷 (21〜30) ----
  S({ moves: 14, parts: ["full", "honeyHill"], intro: INTRO.honey }),
  S({ moves: 17, parts: ["full", "honeySides"], goals: [C(0, 20)] }),
  S({ moves: 15, parts: ["full", "mixHill"] }),
  S({ moves: 17, parts: ["corners", "honeyHill", "vinePairs"] }),
  S({ moves: 18, parts: ["diamond", "honeyFloor"], keys: 2 }),
  S({ moves: 21, parts: ["full", "rockSides", "vineX"] }),
  S({ moves: 23, parts: ["tower", "honeySides"], keys: 3 }),
  S({ moves: 20, types: 6, goals: [C(0, 20), C(5, 20)], intro: INTRO.six }),
  S({ moves: 23, parts: ["corners", "hardCore", "vinePairs"] }),
  S({ moves: 17, parts: ["diamond", "mixHill"], keys: 2 }),

  // ---- いわやま (31〜40) ----
  S({ moves: 28, parts: ["full", "rockFloor", "vineChecker"] }),
  S({ moves: 25, parts: ["funnel"], keys: 3 }),
  S({ moves: 16, parts: ["vase", "honeyHill", "rockDots"] }),
  S({ moves: 19, types: 6, parts: ["full", "vineX"] }),
  S({ moves: 26, parts: ["corners", "hardSides", "honeyHill"] }),
  S({ moves: 25, parts: ["full", "rockHill", "vineCols"], keys: 2 }),
  S({ moves: 26, types: 6, parts: ["diamond"], goals: [C(2, 25), C(4, 25)] }),
  S({ moves: 20, parts: ["tower", "honeySides", "vineX"] }),
  S({ moves: 30, parts: ["full", "hardCore"], keys: 3 }),
  S({ moves: 17, parts: ["corners", "mixHill", "vineX"] }),

  // ---- ひみつの花畑 (41〜50) ----
  S({ moves: 30, types: 6, parts: ["full", "rockSides", "vinePairs"] }),
  S({ moves: 24, parts: ["vase", "honeyFloor"], keys: 3 }),
  S({ moves: 16, parts: ["funnel", "vineX"], goals: [C(3, 25)] }),
  S({ moves: 28, parts: ["full", "hardSides", "hardDots"], goals: [C(3, 20)] }),
  S({ moves: 18, parts: ["diamond", "honeyHill", "vineCols"] }),
  S({ moves: 26, keys: 4 }),
  S({ moves: 19, parts: ["corners", "rockFloor", "vineX"], keys: 2 }),
  S({ moves: 18, parts: ["tower", "mixHill", "vineX"] }),
  S({ moves: 33, types: 6, parts: ["full", "hardCore", "vinePairs"] }),
  S({ moves: 26, parts: ["corners", "honeyHill", "vineX"], keys: 3 }),
];

// ★2・★3 に必要なスコア（AIに各ステージを何度も遊ばせた結果から決めた目安）
const STAR_TABLE = [
  [10000, 18000], [11000, 20000], [7500, 12000], [7500, 12500], [11500, 19000],
  [9500, 16000], [10000, 16500], [12500, 20500], [9000, 14500], [8500, 13500],
  [7500, 12000], [9500, 15000], [10500, 17000], [10000, 16000], [7000, 11500],
  [6500, 10500], [9500, 16000], [13000, 21000], [15500, 25000], [4500, 7500],
  [7500, 12500], [11500, 18500], [8000, 13000], [9500, 16000], [6500, 10500],
  [12500, 21000], [10000, 16000], [6500, 10500], [13500, 22500], [9500, 15500],
  [15500, 25500], [9000, 15000], [8000, 13000], [7000, 12000], [16500, 27000],
  [12000, 19500], [7000, 11000], [8500, 13500], [16500, 26500], [9500, 16000],
  [8000, 13000], [10500, 17500], [9000, 14500], [16500, 26500], [8000, 13000],
  [15000, 24000], [12000, 20000], [7500, 12000], [9500, 15500], [15500, 25000],
];
STAGES.forEach((s, i) => { if (STAR_TABLE[i]) s.stars = STAR_TABLE[i]; });
