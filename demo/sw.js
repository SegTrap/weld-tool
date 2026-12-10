// Service worker: атомарный офлайн-кэш (ТЗ 5.8).
// - Новая сборка загружается целиком во временный кэш, каждый файл сверяется с SHA-256 из precache.json.
// - Любая ошибка (нет сети, неверный хэш) → установка не удалась, продолжает работать прежняя сборка.
// - Рабочий кэш появляется только после проверки всех файлов; старые кэши этой сборки удаляются
//   при активации, а активация наступает, когда закрыты все окна прежней версии.
const BUILD = "demo-087a248bfe56";
const PREFIX = "weld-demo-";            // weld-main- или weld-demo-: сборки не трогают кэши друг друга
const CACHE = PREFIX + BUILD;
const STAGING = CACHE + "-staging";
const COMPLETE = "__complete__";

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const abs = (path) => new URL(path, self.registration.scope).href;

async function install() {
  await caches.delete(STAGING);
  const list = await (await fetch(abs("precache.json"), { cache: "no-store" })).json();
  if (list.build !== BUILD) throw new Error(`precache.json от другой сборки: ${list.build}`);
  const staging = await caches.open(STAGING);
  for (const f of list.files) {
    // no-cache: условный запрос — файл, только что загруженный страницей, не скачивается второй раз;
    // целостность всё равно гарантирует проверка SHA-256 ниже.
    const res = await fetch(abs(f.path), { cache: "no-cache" });
    if (!res.ok) throw new Error(`${f.path}: HTTP ${res.status}`);
    const body = await res.arrayBuffer();
    const sum = hex(await crypto.subtle.digest("SHA-256", body));
    if (sum !== f.sha256) throw new Error(`${f.path}: SHA-256 не совпадает`);
    const headers = new Headers({ "Content-Type": res.headers.get("Content-Type") || "application/octet-stream" });
    await staging.put(abs(f.path), new Response(body, { headers }));
  }
  const final = await caches.open(CACHE);
  for (const req of await staging.keys()) await final.put(req, await staging.match(req));
  await final.put(abs(COMPLETE), new Response(JSON.stringify({ build: BUILD, files: list.files.length })));
  await caches.delete(STAGING);
}

self.addEventListener("install", (e) => e.waitUntil(install()));

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener("message", (e) => {
  if (e.data === "build") e.source.postMessage({ type: "sw-build", build: BUILD });
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = e.request.mode === "navigate" ? abs("index.html") : e.request;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(e.request);
  })());
});
