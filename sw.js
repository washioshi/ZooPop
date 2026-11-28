// オフラインでも遊べるように、ゲームのファイルを端末に保存しておく仕組み（Service Worker）
// ファイルを更新したら VERSION の数字を上げると、新しいファイルに入れ替わる
const VERSION = "animal-pop-v4";
const FILES = [
  "./", "./index.html", "./style.css", "./manifest.webmanifest",
  "./js/config.js", "./js/stages.js", "./js/engine.js", "./js/sound.js", "./js/music.js", "./js/save.js",
  "./js/view.js", "./js/game.js", "./js/map.js", "./js/main.js",
  "./assets/tiger.png", "./assets/pig.png", "./assets/fox.png", "./assets/penguin.png",
  "./assets/rabbit.png", "./assets/bear.png", "./assets/rock.png", "./assets/honey.png",
  "./assets/vine.png", "./assets/vine_overlay.png", "./assets/key.png", "./assets/chest.png",
  "./assets/bomb.png", "./assets/rainbow.png", "./assets/bg.png",
  "./assets/icon-192.png", "./assets/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
