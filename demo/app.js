// Интерфейс вертикального среза (ТЗ 11). Формул здесь нет (П10): все расчёты и проверки — в ядре.
import { Core } from "./bridge.js";

const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : String(kid));
  return el;
};
const fmtMs = (x) => (x == null ? "—" : `${x < 10 ? x.toFixed(1) : Math.round(x)} мс`);
const fmtMB = (x) => (x == null ? "—" : `${(x / 1048576).toFixed(1)} МБ`);

const diag = {
  build: null, variant: null, uiMs: null, coreMs: null, core: null, coreError: null,
  blockedLast: null, blockedMax: null, blockedRoundMax: null,
  computeLast: null, computeMax: null, computeRoundMax: null,
  cacheComplete: false, cacheBytes: null, sw: "нет", update: "",
};

let cfg, methods, core, demo = null;
const views = {};
let current = null;

function setStatus(text) { $("#core-status").textContent = text; }
function refreshStatus() {
  const parts = [];
  if (diag.coreError) parts.push("Ядро не загрузилось");
  else parts.push(diag.core ? "Ядро готово" : "Загрузка ядра…");
  if (diag.cacheComplete) parts.push("Готово к работе без сети");
  if (diag.update) parts.push(diag.update);
  setStatus(parts.join(" · "));
}

// ---------- вкладки ----------
function tabs(list) {
  const nav = $("#tabs");
  nav.replaceChildren(...list.map(([id, title]) =>
    h("button", { "data-tab": id, on: { click: () => show(id) } }, title)));
}
function show(id) {
  current = id;
  for (const b of document.querySelectorAll("#tabs button")) b.setAttribute("aria-selected", String(b.dataset.tab === id));
  $("#view").replaceChildren(views[id]());
}

// ---------- энциклопедия: из methods.json сборки, ядро не нужно ----------
const SLICE = ["heat_input.en1011_1", "arc_power.basic"];
views.enc = () => {
  const box = h("div", {}, h("h2", {}, "Энциклопедия"));
  for (const m of methods.filter((x) => SLICE.includes(x.id))) {
    box.append(h("section", { class: "card" },
      h("h2", {}, m.title),
      h("span", { class: `chip ${m.effective_status}` },
        m.effective_status === "verified" ? "проверено" : "не проверено: число не выдаётся"),
      h("p", {}, m.description || ""),
      h("p", { class: "muted" }, "Входы: ", m.inputs.map((i) => `${i.name} — ${i.title} (${i.unit})`).join("; ")),
      h("p", { class: "muted" }, "Источник: ", m.source ? `${m.source.id}${m.source.locator ? ", " + m.source.locator : ""}` : "—"),
      m.verification_todo ? h("details", {}, h("summary", {}, "Что нужно сверить"),
        h("ul", { class: "plain" }, [].concat(m.verification_todo).map((t) => h("li", {}, t)))) : null));
  }
  return box;
};

// ---------- рабочее место (только основная сборка) ----------
const WORK = "heat_input.en1011_1";
const SLIDER_MAX = { voltage: 60, current: 600, speed: 30, dimensionless: 1 };  // только размах ползунка
const state = { values: { U: 24, I: 200, v: 5, k: 1 }, confirmed: false, last: null };

views.work = () => {
  const m = methods.find((x) => x.id === WORK);
  const out = h("div", { class: "result", id: "work-result" }, "Подтвердите условие применимости.");
  const inputs = m.inputs.map((i) => {
    const phys = i.physical || {};
    const min = phys.min ?? 0;
    const max = Math.max(phys.max ?? SLIDER_MAX[i.dimension] ?? 100, min + 1e-9);
    const step = i.dimension === "dimensionless" ? 0.01 : (i.dimension === "speed" ? 0.1 : 1);
    const num = h("input", { type: "number", inputmode: "decimal", value: state.values[i.name], step, style: "width:6.5em" });
    const rng = h("input", { type: "range", min, max, step, value: state.values[i.name] });
    const set = (v) => { state.values[i.name] = Number(v); num.value = v; rng.value = v; calc(); };
    num.addEventListener("input", () => set(num.value));
    rng.addEventListener("input", () => set(rng.value));
    return h("label", { class: "row" }, h("span", {}, `${i.title}, ${i.unit}`), num, rng);
  });
  const chk = h("input", { type: "checkbox", id: "nowave", checked: state.confirmed,
    on: { change: () => { state.confirmed = chk.checked; calc(); } } });
  async function calc() {
    if (!state.confirmed) { out.className = "result"; out.textContent = "Подтвердите условие применимости."; return; }
    if (!diag.core) { out.textContent = "Ядро ещё загружается…"; return; }
    const req = { method: WORK, inputs: {} };
    for (const i of m.inputs) req.inputs[i.name] = { value: state.values[i.name], unit: i.unit, origin: "manual" };
    const { reply, coreMs, roundMs } = await core.call("run", req);
    if (reply.ok && reply.result.status === "unverified") {
      diag.blockedLast = coreMs;
      diag.blockedMax = Math.max(diag.blockedMax ?? 0, coreMs);
      diag.blockedRoundMax = Math.max(diag.blockedRoundMax ?? 0, roundMs);
    }
    render(out, reply);
  }
  setTimeout(calc);
  return h("div", {},
    h("h2", {}, m.title),
    h("p", { class: "muted" }, "Ползунки задают только удобный размах ввода; это не рекомендуемые и не допустимые значения."),
    ...inputs,
    h("div", { class: "check" }, chk,
      h("label", { for: "nowave" }, "Процесс без управления формой волны (не импульсный): средние U и I применимы.")),
    out);
};

function render(out, reply) {
  if (!reply.ok) { out.className = "result"; out.textContent = `Ошибка ядра: ${reply.error.message}`; return; }
  const r = reply.result;
  out.className = "result";
  const kids = [];
  if (r.status === "unverified") {
    kids.push(h("strong", {}, "Не проверено — число не выдаётся."),
      h("div", { class: "muted" }, "Формула и границы ещё не подтверждены экспертом (ТЗ П1)."));
    const d = r.diagnostics || {};
    if (d.missing?.length) kids.push(h("div", {}, "Не хватает: ", d.missing.join(", ")));
    if (d.invalid?.length) kids.push(h("ul", { class: "plain" }, d.invalid.map((t) => h("li", {}, t))));
    if (d.violations?.length) kids.push(h("div", {}, "Вне области применимости (границы не проверены): ",
      d.violations.map((v) => `${v.input} ${v.limit === "min" ? "<" : ">"} ${v.bound}`).join(", ")));
  } else {
    kids.push(h("strong", {}, `Статус: ${r.status}`));
  }
  out.replaceChildren(...kids);
}

// ---------- диагностика ----------
views.diag = () => {
  const rows = () => [
    ["Сборка", `${diag.build} (${diag.variant}${cfg.stub ? ", ЗАГЛУШКА ЯДРА" : ""})`],
    ["Интерфейс виден", fmtMs(diag.uiMs)],
    ["Ядро готово", diag.coreError ? `ошибка: ${diag.coreError}` : fmtMs(diag.coreMs)],
    ["Отклик: заблокированный метод (Worker, последний / наибольший)", `${fmtMs(diag.blockedLast)} / ${fmtMs(diag.blockedMax)}`],
    ["То же, полный путь страница → Worker → страница (наибольший)", fmtMs(diag.blockedRoundMax)],
    ...(cfg.variant === "demo" ? [
      ["Отклик: вычисление примера (Worker, последний / наибольший)", `${fmtMs(diag.computeLast)} / ${fmtMs(diag.computeMax)}`],
      ["То же, полный путь (наибольший)", fmtMs(diag.computeRoundMax)]] : []),
    ["Память ядра (Wasm)", fmtMB(core?.wasm)],
    ["JS-куча страницы (оценка Chrome)", fmtMB(performance.memory?.usedJSHeapSize)],
    ["JS-куча Worker", "в инструментах разработчика (тест 6)"],
    ["Офлайн-кэш", `${diag.cacheComplete ? "полный" : "неполный"}, ${fmtMB(diag.cacheBytes)}`],
    ["Сеть", navigator.onLine ? "есть" : "нет"],
    ["Service worker", diag.sw],
    ["Python / ядро", diag.core ? `${diag.core.python} / weldcore ${diag.core.core}` : "—"],
    ["Обновление", diag.update || "—"],
  ];
  const table = h("table", { class: "diag" });
  const fill = () => table.replaceChildren(...rows().map(([k, v]) => h("tr", {}, h("td", {}, k), h("td", {}, v))));
  fill();
  const copy = h("button", { class: "primary", on: { click: async () => {
    const text = rows().map(([k, v]) => `${k}: ${v}`).join("\n");
    try { await navigator.clipboard.writeText(text); copy.textContent = "Скопировано"; }
    catch { copy.textContent = "Не удалось скопировать"; }
  } } }, "Скопировать");
  const timer = setInterval(() => { if (current === "diag") fill(); else clearInterval(timer); }, 1000);
  return h("div", {}, h("h2", {}, "Диагностика"), table, h("p", {}, copy));
};

// ---------- офлайн и обновления ----------
async function checkCache() {
  try {
    const cache = await caches.open(cfg.cachePrefix + cfg.build);
    diag.cacheComplete = Boolean(await cache.match(new URL("__complete__", location.href).href));
    diag.cacheBytes = diag.cacheComplete ? cfg.precacheBytes : null;
  } catch { diag.cacheComplete = false; }
  refreshStatus();
}

async function registerSW() {
  if (!("serviceWorker" in navigator)) { diag.sw = "не поддерживается"; return; }
  try {
    const reg = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
    const track = (w) => {
      if (!w) return;
      diag.update = navigator.serviceWorker.controller ? "Загружается обновление" : "";
      refreshStatus();
      w.addEventListener("statechange", () => {
        if (w.state === "installed") diag.update = navigator.serviceWorker.controller
          ? "Обновление готово — применится после перезапуска" : "";
        if (w.state === "redundant" && !w.__activated) diag.update = navigator.serviceWorker.controller
          ? "Обновление не загрузилось — работает прежняя версия" : "Офлайн-кэш не создан";
        if (w.state === "activated") { w.__activated = true; diag.update = ""; }
        diag.sw = w.state; refreshStatus(); checkCache();
      });
    };
    track(reg.installing);
    reg.addEventListener("updatefound", () => track(reg.installing));
    diag.sw = (reg.active && reg.active.state) || (reg.installing && "installing") || "?";
    await navigator.serviceWorker.ready;
    diag.sw = "activated";
    checkCache();
  } catch (e) { diag.sw = `ошибка: ${e.message}`; }
  refreshStatus();
}

// ---------- запуск ----------
async function main() {
  cfg = await (await fetch("./config.json")).json();
  methods = await (await fetch("./methods.json")).json();
  diag.build = cfg.build; diag.variant = cfg.variant;
  if (cfg.variant === "demo") {
    demo = await import("./demo.js");
    views.demo = () => demo.view({ h, core, diag, ready: () => Boolean(diag.core) });
    $("#banner").hidden = false;
    $("#banner").textContent = demo.LABEL;
    tabs([["enc", "Энциклопедия"], ["demo", "Примеры"], ["diag", "Диагностика"]]);
  } else {
    tabs([["enc", "Энциклопедия"], ["work", "Расчёт"], ["diag", "Диагностика"]]);
  }
  show("enc");
  requestAnimationFrame(() => requestAnimationFrame(() => { diag.uiMs = performance.now(); refreshStatus(); }));

  core = new Core((stageName) => { if (!diag.core) setStatus(`Загрузка ядра: ${stageName}…`); });
  core.ready.then((ping) => {
    diag.core = ping; diag.coreMs = core.readyAt; refreshStatus();
    if (current !== "enc") show(current);
  }).catch((e) => { diag.coreError = e.message; refreshStatus(); });

  registerSW();
  addEventListener("online", refreshStatus);
  addEventListener("offline", refreshStatus);
}

main().catch((e) => setStatus(`Ошибка запуска: ${e.message}`));
