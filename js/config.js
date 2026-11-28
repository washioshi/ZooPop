// ============================================================
//  設定：キャラクター・画像・ゲームのルールの数値
// ============================================================

const SIZE = 8; // 盤面は 8×8

// ピースのキャラクター（types:5 のステージは 0〜4、types:6 は 0〜5 を使う）
const CHARS = [
  { name: "トラ",     img: "assets/tiger.png",   color: "#f7b52c" },
  { name: "ブタ",     img: "assets/pig.png",     color: "#62c043" },
  { name: "キツネ",   img: "assets/fox.png",     color: "#f2772a" },
  { name: "ペンギン", img: "assets/penguin.png", color: "#3f9be8" },
  { name: "ウサギ",   img: "assets/rabbit.png",  color: "#f48fb6" },
  { name: "クマ",     img: "assets/bear.png",    color: "#a25ed8" },
];

// ギミック・特殊ピースなどの画像
const IMG = {
  rock:    "assets/rock.png",
  honey:   "assets/honey.png",
  vine:    "assets/vine_overlay.png", // ピースの上にかぶせるツタ
  vineIcon:"assets/vine.png",         // 目標表示用
  key:     "assets/key.png",
  chest:   "assets/chest.png",
  bomb:    "assets/bomb.png",
  rainbow: "assets/rainbow.png",
  bg:      "assets/bg.png",
};

// スコアの計算に使う数値
const SCORE = {
  piece: 30,     // ピース1個
  special: 120,  // 特殊ピースを作った
  block: 80,     // 岩・ハチミツにダメージ
  vine: 60,      // ツタを外した
};
