// Модульный Worker ядра (ТЗ 4.7, 6.5: классические Worker в Pyodide 314 не поддерживаются).
// Протокол: страница шлёт {id, op, ...}; Worker отвечает {type:"reply", raw, coreMs, wasm}.
// coreMs — время внутри Worker от получения запроса до готового ответа (ТЗ 11.3, отклик (а)/(б)).
const t0 = performance.now();
let api = null;
let py = null;
const queue = [];

function stage(name) { postMessage({ type: "stage", name, ms: performance.now() - t0 }); }

function wasmBytes() {
  // Линейная память WebAssembly не входит в JS heap size (ТЗ 11.3) — читаем её размер напрямую.
  try {
    const m = py && py._module;
    const buf = (m && m.wasmMemory && m.wasmMemory.buffer) || (m && m.HEAP8 && m.HEAP8.buffer);
    return buf ? buf.byteLength : null;
  } catch { return null; }
}

function serve(req) {
  const s = performance.now();
  let raw;
  try {
    raw = api.handle(JSON.stringify(req));
  } catch (err) {
    raw = JSON.stringify({ id: req.id, ok: false, error: { type: "WorkerError", message: String(err) } });
  }
  postMessage({ type: "reply", raw, coreMs: performance.now() - s, wasm: wasmBytes() });
}

onmessage = (e) => { if (api) serve(e.data); else queue.push(e.data); };

async function boot() {
  const cfg = await (await fetch("./config.json")).json();
  stage("загрузка Pyodide");
  const { loadPyodide } = await import("./pyodide/pyodide.mjs");
  py = await loadPyodide({ indexURL: new URL("./pyodide/", import.meta.url).href });
  stage("распаковка ядра");
  const buf = await (await fetch("./core.zip")).arrayBuffer();
  py.unpackArchive(buf, "zip", { extractDir: "/home/pyodide/app" });
  py.runPython("import sys\nif '/home/pyodide/app' not in sys.path: sys.path.insert(0, '/home/pyodide/app')");
  api = py.pyimport("weldapi");
  if (cfg.variant === "demo") {
    const vectors = await (await fetch("./examples.json")).text();
    py.pyimport("weldemo").install(vectors);
  }
  const ping = JSON.parse(api.handle(JSON.stringify({ id: 0, op: "ping" }))).result;
  postMessage({ type: "ready", ping, ms: performance.now() - t0, wasm: wasmBytes() });
  while (queue.length) serve(queue.shift());
}

boot().catch((err) => postMessage({ type: "fatal", message: String((err && err.stack) || err) }));
