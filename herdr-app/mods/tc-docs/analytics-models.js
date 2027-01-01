// The Models tab of Analytics. Only the program's in-memory totals for this period reach it.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { SMALL } from "./shared/charts.js";
import { figures, figuresPx } from "./shared/figures.js";
import { byName, compact, thousands } from "./shared/format.js";
import { ICON, LINE_HIGH, ROW, TEXT, WORDS_TALL, distance, textStyle, typeSize } from "./shared/look.js";
import { pretty } from "./shared/pretty.js";
import { tipOn } from "./shared/tip.js";
import { isModelName } from "./shared/usage.js";
import { makerIcon, modelName } from "./shared/model-name.js";
import { programMark } from "./shared/program-mark.js";
import { FACT_GAP } from "./shared/spaced.js";

// token-spend.mjs counts in these units. Round only after adding all projects.
const UNITS_PER_DOLLAR = 1e10,
  CENT = UNITS_PER_DOLLAR / 100;
const positive = (n) => Number.isSafeInteger(n) && n > 0;
function valid(row) {
  return (
    typeof row?.project === "string" &&
    !/[\x00-\x1f\\/]/.test(row.project) &&
    (row.model === null || isModelName(row.model)) &&
    typeof row.unpriced === "boolean" &&
    (row.units === null ? row.unpriced : positive(row.units)) &&
    (row.calls === null
      ? row.tokens === null && row.model === null && !row.unpriced
      : positive(row.calls) && positive(row.tokens) && row.tokens >= row.calls)
  );
}

function rowsOf({ usage, models }) {
  if (usage?.waits || models == null) return [];
  const values = usage?.parts.flatMap(({ values }) => values) ?? [],
    known = values.reduce((sum, n) => sum + Math.round(n * UNITS_PER_DOLLAR), 0);
  // Overview rounds each part of each day to cents. The private response
  // sums the original units, so allow only that much rounding error.
  if (Array.isArray(models) && models.every(valid)) {
    const sum = models.reduce((n, row) => n + (row.units ?? 0), 0);
    if (Number.isSafeInteger(sum) && Math.abs(sum - known) <= (values.length * CENT) / 2) return models;
  }
  return null;
}

// One that says who sells it stays whole, since the same model can be there from two.
const nameOf = (model) => (model === null ? "Unattributed" : model.includes("/") ? model : modelName(model));

function add(total, row) {
  for (const field of ["units", "tokens", "calls", "jobs", "known", "sentBack"])
    if (row[field] != null) total[field] = (total[field] ?? 0) + row[field];
  if (row.unpriced) total.unpriced = true;
}

function grouped(rows, byProject) {
  const groups = new Map();
  for (const row of rows) {
    const key = byProject ? row.project : "";
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key),
      name = nameOf(row.model),
      label = [name, row.effort].filter(Boolean).join(" ");
    if (!group.has(label)) group.set(label, { label, name, effort: row.effort, model: row.model });
    add(group.get(label), row);
  }
  // Names stay in the same order as amounts change. Missing labels come last.
  const order = (a, b) => (a && b ? byName(a, b) : Number(!a) - Number(!b));
  return [...groups]
    .sort(([a], [b]) => order(a, b))
    .map(([project, models]) => ({
      project,
      rows: [...models.values()].sort((a, b) => order(a.model && a.label, b.model && b.label)),
    }));
}

function price(units, unpriced = false) {
  if (units == null) return "Unknown";
  const [whole, cents] = (Math.round(units / CENT) / 100).toFixed(2).split(".");
  return (units < CENT ? "<$0.01" : `$${thousands(whole)}.${cents}`) + (unpriced ? "+" : "");
}

// A rate takes seven recorded outcomes, even if more jobs finished.
const rateOf = (row) => row.known >= 7 && `${Math.round((100 * row.sentBack) / row.known)}%`;
function returns(t, row, hasRates) {
  const rate = rateOf(row);
  return (
    h_flex()
      .gap(FACT_GAP)
      .child(
        div()
          .text_color(t.muted)
          .child(figures(row.known ? `${thousands(row.sentBack)} of ${thousands(row.known)}` : "–", TEXT)),
      )
      // Its own column, also for one with no rate yet, so the counts end on one line. With no rate at all there's none.
      .children(
        hasRates
          ? [
              h_flex()
                .w(figuresPx("100%", TEXT))
                .justify_end()
                .children(rate ? [figures(rate, TEXT)] : []),
            ]
          : [],
      )
  );
}

// Its maker's icon, its name in medium and its effort lighter. With an icon to line up with (`hasIcons`), a model with none starts where the names
// do, and what's no model starts at the edge, like the total. In a narrow pane the icon alone says Claude and the effort is
// under the name, or the version would be cut off.
const modelCell = (t, { name, effort, model }, { hasIcons, narrow }) => {
  const maker = makerIcon(name);
  return h_flex()
    .gap(distance.icon)
    .items_center()
    .children(
      model && hasIcons
        ? [
            div()
              .w(ICON)
              .flex_none()
              .children(maker ? [programMark(maker, ICON, t.foreground)] : []),
          ]
        : [],
    )
    .child(
      (narrow ? v_flex() : h_flex().gap(FACT_GAP))
        .min_w(0)
        .child(
          div()
            .min_w(0)
            .truncate()
            .map(textStyle.label)
            .when(!model, (el) => el.text_color(t.muted))
            .child(narrow && maker ? name.replace(/^Claude /, "") : name),
        )
        .children(effort ? [div().flex_none().text_color(t.muted).child(effort)] : []),
    );
};

function table(t, groups, room, byProject, jobs = false) {
  // Leave room for the model name before shortening the counts.
  const narrow = room < 540,
    gap = narrow ? distance.icon : distance.groups,
    // The second table's first count ends under the first one's price.
    widths = jobs ? (narrow ? [42, 146] : [110, 132 + gap + 84]) : narrow ? [78, 56, 42] : [110, 132, 84],
    line = () => h_flex().w(room).gap(gap).items_center().flex_none(),
    cell = (i) => h_flex().w(widths[i]).flex_none().justify_end(),
    name = () => div().flex_1().min_w(0).truncate();
  const head = () =>
    line()
      .h(26)
      .text_size(SMALL)
      .text_color(t.muted)
      .child(name().child("Model"))
      .children(
        (jobs ? ["Jobs", "Sent back"] : ["List price", "Tokens", "Calls"]).map((text, i) => cell(i).child(text)),
      );
  const total = {};
  const draw = (row, id, its = { hasIcons: false, hasRates: false }) => {
    const label = row === total ? "Known total" : row.label;
    return line()
      .h(narrow && row.effort ? 48 : 30)
      .text_size(TEXT)
      .text_color(t.foreground)
      .when(row === total, (el) => el.border_t_1().border_color(t.border).map(textStyle.emphasis))
      .child(
        name()
          .when(row === total, (el) => el.child(label))
          .when(row !== total, (el) => el.child(modelCell(t, row, { ...its, narrow })))
          .map(tipOn(t, id, label, { cut: TEXT })),
      )
      .children(
        jobs
          ? [cell(0).child(figures(thousands(row.jobs), TEXT)), cell(1).child(returns(t, row, its.hasRates))]
          : [row.units, row.tokens, row.calls].map((n, k) => {
              const full = k === 0 ? price(n, row.unpriced) : Number.isSafeInteger(n) ? thousands(n) : "–",
                short = figuresPx(full, TEXT) > widths[k] && n != null,
                text = short
                  ? k === 0
                    ? `$${compact(n / UNITS_PER_DOLLAR)}${row.unpriced ? "+" : ""}`
                    : compact(n)
                  : full;
              // Its + hangs past the column's edge, so the digits stay in line.
              const isPart = k === 0 && text.endsWith("+");
              return cell(k)
                .relative()
                .child(figures(isPart ? text.slice(0, -1) : text, TEXT))
                .when(isPart, (el) => el.child(div().absolute().left(widths[k]).child("+")))
                .map(tipOn(t, `${id}-${k}`, short ? full : null));
            }),
      );
  };
  const prefix = jobs ? "job" : "model";
  const tables = groups.map(({ project, rows }, index) => {
    const its = { hasIcons: rows.some(({ name }) => makerIcon(name)), hasRates: rows.some(rateOf) };
    return v_flex()
      .w(room)
      .flex_none()
      .children(
        byProject
          ? [
              div()
                .w(room)
                .flex_none()
                .truncate()
                .text_color(t.foreground)
                .text_size(TEXT)
                .map(textStyle.section)
                .child(project || "No project")
                .map(tipOn(t, `${prefix}-project-${index}`, project, { cut: TEXT })),
            ]
          : [],
      )
      .child(head())
      .children(
        rows.map((row, i) => {
          add(total, row);
          return draw(row, `${prefix}-${index}-${i}`, its);
        }),
      );
  });
  const sum = () => draw(total, "models-total");
  // Its line has as much room over it as under it, so it's the last row of the one list, and under several its words stand as far below it as the lists do over it.
  if (!jobs && groups.length > 1)
    tables.push(
      sum()
        .h(30 + distance.groups)
        .pt(distance.groups),
    );
  else if (!jobs && groups[0]?.rows.length > 1) tables[0].child(sum());
  return tables;
}

export function modelsDrawn(t, span, room, split, end) {
  const counts = rowsOf(span),
    rows = counts ?? [],
    jobs = Array.isArray(span.jobs) ? span.jobs : [],
    hasProjects = rows.some((row) => row.project) || jobs.some((row) => row.project),
    byProject = hasProjects && split === "project",
    measured = rows.some((row) => row.calls !== null),
    unknown = span.usage?.unpriced || rows.some((row) => row.unpriced),
    gap = rows.some((row) => row.calls === null),
    note = (s) => div().text_size(TEXT).line_height(WORDS_TALL).text_color(t.muted).child(pretty(s)),
    title = (s) => div().text_size(typeSize.lead).map(textStyle.section).text_color(t.foreground).child(pretty(s));
  function emptyMessage() {
    if (span.usage?.waits) return "Claude Code usage is still loading.";
    if (span.models == null) return "Model counts are still loading.";
    if (!counts) return "Model counts are unavailable.";
    if (rows.length || unknown) return "This usage was recorded before model tracking began.";
    return "No usage recorded for this period.";
  }
  return v_flex()
    .w(room)
    .gap(distance.groups)
    .flex_none()
    .child(
      (room < 360 ? v_flex().items_start() : h_flex().items_center().justify_between())
        .gap(distance.next)
        .child(title("Which models did you use?"))
        .children(
          hasProjects
            ? [
                room < 360
                  ? end.of
                  : div()
                      .flex_none()
                      .my((LINE_HIGH - ROW) / 2)
                      .child(end.of),
              ]
            : [],
        ), // As beside Overview's.
    )
    .children(measured ? [] : [note(emptyMessage())])
    .children(table(t, grouped(rows, byProject), room, byProject))
    .child(
      v_flex()
        .gap(distance.near)
        .children(gap && measured ? [note("Unattributed includes usage from before model tracking began.")] : [])
        .children(
          unknown
            ? [
                note(
                  rows.some((r) => r.unpriced) && rows.some((r) => r.units !== null)
                    ? "A + marks a known subtotal. Some calls have no list price."
                    : "Some calls have no known list price.",
                ),
              ]
            : [],
        )
        .children(
          rows.length
            ? [
                note(
                  "Claude Code and OpenCode on this computer, including helpers. List prices exclude subscription fees and cloud jobs.",
                ),
              ]
            : [],
        ),
    )
    .children(
      jobs.length
        ? [
            title("How often did reviews send work back?").mt(distance.sections - distance.groups), // As far from what's over it as Overview's parts are.
            ...table(t, grouped(jobs, byProject), room, byProject, true),
            note("Jobs include all finished HQ work. Rates start at 7 known review outcomes."),
          ]
        : [],
    );
}
