// ============================================================
//  ステージマップ（下から上へ進んでいく道）
// ============================================================

const StageMap = (() => {
  const $ = (id) => document.getElementById(id);
  const GAP = 100;        // ステージ同士の縦の間隔(px)
  const TOP_PAD = 150;
  const BOTTOM_PAD = 130;
  const DECOR = [
    ["🌳", "🌲", "🍄", "🌼"],
    ["🌿", "🌳", "🍃", "🌲"],
    ["🌻", "🐝", "🍯", "🌾"],
    ["🪨", "⛰️", "🌲", "🌿"],
    ["🌸", "🌷", "🌼", "🦋"],
  ];

  const height = () => TOP_PAD + (STAGES.length - 1) * GAP + BOTTOM_PAD;
  // i番目のステージの位置（x は %、y は px）
  function pos(i) {
    return { x: 50 + 28 * Math.sin(i * 0.9), y: TOP_PAD + (STAGES.length - 1 - i) * GAP };
  }
  // いつも同じになる疑似乱数（飾りの配置用）
  const rand = (n) => {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };

  function areaOf(i) {
    let a = 0;
    AREAS.forEach((area, idx) => { if (i >= area.from) a = idx; });
    return a;
  }

  // unlock: いま開いたばかりのステージ番号（ポンと出てくる演出をする）
  function render(unlock = null) {
    const inner = $("map-inner");
    inner.innerHTML = "";
    const H = height();
    inner.style.height = H + "px";
    const W = inner.clientWidth || 360;
    const unlocked = Save.unlocked();

    // エリアごとの地面の色と名前
    AREAS.forEach((area, idx) => {
      const last = idx + 1 < AREAS.length ? AREAS[idx + 1].from - 1 : STAGES.length - 1;
      const top = idx === AREAS.length - 1 ? 0 : pos(last).y - GAP / 2;
      const bottom = idx === 0 ? H : pos(area.from).y + GAP / 2;
      const band = div("area-band", inner);
      band.style.top = top + "px";
      band.style.height = bottom - top + "px";
      band.style.background = `linear-gradient(180deg, ${area.ground}, ${shade(area.ground, -12)})`;
      const label = div("area-label", inner);
      label.textContent = area.name;
      label.style.top = pos(last).y - GAP / 2 + 8 + "px";
      if (idx === AREAS.length - 1) label.style.top = pos(last).y - 95 + "px";
    });

    // 道
    const pts = STAGES.map((_, i) => {
      const p = pos(i);
      return [(p.x / 100) * W, p.y];
    });
    let d = `M ${pts[0][0]} ${pts[0][1] + 60}  L ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const my = (y0 + y1) / 2;
      d += ` C ${x0} ${my}, ${x1} ${my}, ${x1} ${y1}`;
    }
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "map-path");
    svg.setAttribute("width", W);
    svg.setAttribute("height", H);
    for (const [cls, w] of [["edge", 30], ["road", 22], ["dash", 3]]) {
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", cls);
      path.setAttribute("stroke-width", w);
      svg.appendChild(path);
    }
    inner.appendChild(svg);

    // 飾り（木や花）
    STAGES.forEach((_, i) => {
      const p = pos(i);
      const set = DECOR[areaOf(i)];
      for (let j = 0; j < 2; j++) {
        const side = p.x > 50 ? -1 : 1;
        const x = Math.max(4, Math.min(92, p.x + side * (24 + rand(i * 7 + j) * 18)));
        const deco = div("deco", inner);
        deco.textContent = set[Math.floor(rand(i * 3 + j * 11) * set.length)];
        deco.style.left = x + "%";
        deco.style.top = p.y - 40 + j * 45 + rand(i + j) * 20 + "px";
        deco.style.fontSize = 24 + rand(i * 5 + j) * 14 + "px";
      }
    });

    // ステージボタン
    STAGES.forEach((_, i) => {
      const p = pos(i);
      const stars = Save.stars(i);
      const state = i < unlocked || stars ? "done" : i === unlocked ? "current" : "locked";
      const node = document.createElement("button");
      node.className = "node " + state;
      node.style.left = p.x + "%";
      node.style.top = p.y + "px";
      node.innerHTML =
        `<span class="num">${state === "locked" ? "🔒" : i + 1}</span>` +
        `<span class="node-stars">${[1, 2, 3].map((s) => `<i class="${stars >= s ? "on" : ""}">★</i>`).join("")}</span>`;
      if (state !== "locked") {
        node.addEventListener("click", () => {
          Sound.button();
          App.stageModal(i);
        });
      }
      inner.appendChild(node);
      if (i === unlock && state === "current") {
        node.classList.add("unlocking");
        setTimeout(() => { Sound.unlock(); Haptics.vibe(20); }, 450);
      }
      if (state === "current") {
        const me = div("me-marker", inner);
        me.style.left = p.x + "%";
        me.style.top = p.y - 84 + "px";
        img(CHARS[2].img, "", me);
      }
    });

    $("star-total").textContent = Save.totalStars();
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, v + amt));
    return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
  }

  function scrollTo(i) {
    const sc = $("map-scroll");
    sc.scrollTop = pos(i).y - sc.clientHeight * 0.6;
  }

  return {
    render,
    scrollToCurrent() { scrollTo(Save.unlocked()); },
    scrollTo,
  };
})();
