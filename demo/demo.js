// Только демонстрационная сборка (ТЗ 11.5). В основную сборку файл не попадает (tools/build_web.py).
// Свободного ввода нет: пользователь выбирает встроенный синтетический пример.
export const LABEL = "Демонстрация. Синтетический пример. Не для сварочных работ";

let examples = null;

export function view({ h, core, diag, ready }) {
  const box = h("div", {}, h("h2", {}, "Синтетические примеры"),
    h("p", { class: "muted" }, "Значения условные и служат только для проверки реализации формулы. Формула не проверена экспертом."));
  const out = h("div", { class: "result" }, ready() ? "Выберите пример." : "Ядро ещё загружается…");
  const list = h("div", {});
  box.append(list, out);
  if (!ready()) return box;

  const run = async (n) => {
    const { reply, coreMs, roundMs } = await core.call("demo_run", { n });
    if (!reply.ok) { out.textContent = `Ошибка: ${reply.error.message}`; return; }
    const r = reply.result;
    if (r.outputs) {
      diag.computeLast = coreMs;
      diag.computeMax = Math.max(diag.computeMax ?? 0, coreMs);
      diag.computeRoundMax = Math.max(diag.computeRoundMax ?? 0, roundMs);
    }
    out.className = r.outputs ? "result ok" : "result";
    out.replaceChildren(
      h("strong", {}, r.label),
      h("div", {}, `Пример ${r.n}: ${r.case}`),
      ...(r.outputs
        ? Object.entries(r.compare).map(([k, c]) =>
            h("div", {}, `${k} = ${Number(c.got.toPrecision(12))} ${c.unit} (ожидается ${c.expected} ${c.unit})`))
        : [h("div", {}, r.blocked)]),
      h("div", { class: "muted" }, `Статус метода в реестре: ${r.registry_status} — не меняется.`));
  };

  const fill = (items) => list.replaceChildren(...items.map((e) =>
    h("button", { class: "ex", on: { click: () => run(e.n) } },
      `${e.n}. ${e.case}`, h("div", { class: "muted" },
        Object.entries(e.inputs).map(([k, p]) => `${k} = ${p[0]} ${p[1]}`).join(", ")))));
  if (examples) fill(examples);
  else core.call("demo_list").then(({ reply }) => { examples = reply.result; fill(examples); });
  return box;
}
