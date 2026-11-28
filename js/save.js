// ============================================================
//  セーブ（ブラウザの localStorage に保存。同じ端末・同じブラウザで続きから遊べる）
// ============================================================

const Save = (() => {
  const KEY = "animal-pop-save-v1";
  let data = { stars: {}, best: {}, sound: true, music: true, vibe: true };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) data = Object.assign(data, saved);
  } catch (e) { /* 壊れていたら新しく始める */ }

  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 保存できない環境 */ }
  }

  return {
    stars(i) { return data.stars[i] || 0; },
    best(i) { return data.best[i] || 0; },
    // 遊べる一番先のステージ番号（0から数える）
    unlocked() {
      let n = 0;
      while (data.stars[n]) n++;
      return Math.min(n, STAGES.length - 1);
    },
    totalStars() {
      return Object.values(data.stars).reduce((a, b) => a + b, 0);
    },
    // クリア結果を記録。ハイスコア更新なら true
    record(i, stars, score) {
      if (stars > (data.stars[i] || 0)) data.stars[i] = stars;
      const isBest = score > (data.best[i] || 0);
      if (isBest) data.best[i] = score;
      write();
      return isBest;
    },
    get sound() { return data.sound; },
    set sound(v) { data.sound = v; write(); },
    get music() { return data.music; },
    set music(v) { data.music = v; write(); },
    get vibe() { return data.vibe; },
    set vibe(v) { data.vibe = v; write(); },
    reset() { data = { stars: {}, best: {}, sound: data.sound, music: data.music, vibe: data.vibe }; write(); },
  };
})();
