// Мост страницы к Worker ядра. В интерфейсе нет формул и правил (П10): только запросы и ответы.
export class Core {
  constructor(onStage) {
    this.next = 1;
    this.pending = new Map();
    this.onStage = onStage || (() => {});
    this.wasm = null;
    this.readyAt = null;
    this.ready = new Promise((resolve, reject) => { this._resolve = resolve; this._reject = reject; });
    this.worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = (e) => this._message(e.data);
    this.worker.onerror = (e) => this._reject(new Error(e.message || "ошибка Worker"));
  }

  _message(m) {
    if (m.wasm != null) this.wasm = m.wasm;
    if (m.type === "stage") this.onStage(m.name);
    else if (m.type === "ready") { this.readyAt = performance.now(); this._resolve(m.ping); }
    else if (m.type === "fatal") this._reject(new Error(m.message));
    else if (m.type === "reply") {
      const reply = JSON.parse(m.raw);
      const p = this.pending.get(reply.id);
      if (!p) return;
      this.pending.delete(reply.id);
      p.resolve({ reply, coreMs: m.coreMs, roundMs: performance.now() - p.t });
    }
  }

  call(op, args = {}) {
    const id = this.next++;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve, t: performance.now() });
      this.worker.postMessage({ id, op, ...args });
    });
  }
}
