// The page of parts names real things: every shared part that draws is on it, and the finder reads a marked photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { focus_handle, host, loadMod, nested, text, theme } from "../test/fake-host.mjs";
import { SAME, SCENES, boxesIn, colorOf, filled } from "./same.mjs";

const at = (path) => new URL(path, import.meta.url);

// What draws but is shown by a real screen instead, further up the page.
const LEFT_OUT = { "centered.js": "a choice's letter and a space's number", "choice-letter.js": "a question's choices, in the Inbox and in Docs", "hand-over.js": "nothing, it says when one card or tooltip takes another's place", "open-menu.js": "the right-click menus", "place.js": "nothing, it says where a tooltip, a card or a menu opens", "select.js": "an agent's card, with the pointer on it", "dialog.js": "the question before a space closes", "sessions.js": "the session picker over Changes and Files", "saved-picture.js": "the card on an Activity row whose agent saved one", "scroll-bar.js": "any long list, with the pointer on it", "row-views.js": "nothing, it only holds each row in a view of its own", "keep-typing.js": "nothing, it draws a box nobody sees", "tab-strip.js": "the tabs at the top with more than fit", "inbox-cards.js": "a row of the Inbox, with the pointer on it", "float-bar.js": "a doc with a question, scrolled down", "page-bar.js": "the row over a page", "tab-asks.js": "an open doc's tab, with the pointer on it", "page-buttons.js": "the top of the sidebar" };

test("every shared part that draws is on the page, or says why it isn't", () => {
  const page = readFileSync(at("./tc-parts/main.js"), "utf8");
  const drawing = readdirSync(at("../shared/")).filter((name) => name.endsWith(".js") && !name.includes(".test.") && /from "gpui-(kit|base)"/.test(readFileSync(at(`../shared/${name}`), "utf8")));
  const missing = drawing.filter((name) => !page.includes(`"./shared/${name}"`) && !LEFT_OUT[name]);
  assert.deepEqual(missing, []);
});

test("what the page takes from a shared part is still there, since it opens blank without it", () => {
  const page = readFileSync(at("./tc-parts/main.js"), "utf8");
  const gone = [...page.matchAll(/^import \{ (.+) \} from "\.\/shared\/(.+)";$/gm)].flatMap(([, names, file]) => {
    const part = readFileSync(at(`../shared/${file}`), "utf8");
    return names.split(", ").map((name) => name.split(" as ")[0]).filter((name) => !new RegExp(`^export (const|class|(async )?function) (.*[ ,])?${name}\\b|^export \\{[^}]*\\b${name}\\b`, "m").test(part)).map((name) => `${name} in ${file}`);
  });
  assert.deepEqual(gone, []);
});

// All but "reading", which measures letters as only Herdr can.
test("the pages of parts draw", async () => {
  const { default: Parts } = await loadMod("../parts/tc-parts/main.js"), cx = { theme, notify() {}, spawn() {}, timer: { after() {} }, focus_handle }, page = new Parts();
  page.init({}, cx);
  for (const [name, says] of [["controls", /Icon button/], ["rows", /Check, and arrows/], ["boxes", /Its story/]]) { page.page = name; assert.match(text(page.render(cx)), says); }
});

test("the probe finds a row that's a view of its own, and only the view it's in presses it", async () => {
  const shared = mkdtempSync(join(tmpdir(), "probe-test-"));
  try {
    // The probe changes what every element does, so it gets elements of its own here.
    writeFileSync(join(shared, "kit.js"), `class El { constructor() { this.held = []; } id(id) { this.name = id; return this; } child(el) { this.held.push(el); return this; } bg(color) { this.color = color; return this; } on_click(press) { this.press = press; return this; } }
for (const same of ["relative", "absolute", "inset_0", "on_hover", "on_mouse_move", "on_open_change", "on_mouse_down", "hover", "active"]) El.prototype[same] = function () { return this; };
export const div = () => new El();`);
    writeFileSync(join(shared, "probe.js"), readFileSync(at("./probe.js"), "utf8").replace('"gpui-kit"', '"./kit.js"'));
    writeFileSync(join(shared, "row-views.js"), `export * from ${JSON.stringify(at("../shared/row-views.js").href)};`);
    let asks = { n: 0 };
    host.reset({ readTextFile: async () => JSON.stringify(asks) });
    const { drawnBy, probe } = await import(pathToFileURL(join(shared, "probe.js")).href), { RowViews } = await import("../shared/row-views.js"), { div } = await import(pathToFileURL(join(shared, "kit.js")).href);
    const pressed = [], ticks = [], waits = [];
    const cx = { new: (View, props) => nested(View, props, cx), notify() {}, timer: { every: (_ms, fn) => ticks.push(fn), after: (_ms, fn) => waits.push(fn) }, spawn: (fn) => fn(cx) };
    // Two views of one mod, as the sidebar's parts are, with the rows in the second.
    let drawn;
    const rows = new RowViews(), other = { render: () => div() }, list = { render: (cx) => rows.drawing(cx, () => rows.row(theme(), "a", () => (drawn = div().id("the-row").on_click((_e, by) => pressed.push(by))), { look: "same" })) };
    const from = new Map([other, list].map((view) => [view, { ...cx, spawn: (fn) => fn(from.get(view)) }]));
    for (const view of [other, list]) probe(view, cx, "tc-side");
    // A row's own view draws once the list has, and only when it's told to.
    const draw = () => { const told = []; for (const view of [other, list]) drawnBy("tc-side", () => view.render(cx)); for (const fn of waits.splice(0)) fn({ ...cx, notify: (one) => told.push(one) }); for (const one of told) one?.view.render(cx); };
    const ask = async (more) => { asks = { n: asks.n + 1, ...more }; for (const [i, tick] of ticks.entries()) tick(from.get([other, list][i])); await new Promise((resolve) => setTimeout(resolve, 5)); };
    draw(); draw();
    await ask({ mark: { "tc-side/the-row": "#ff08ff" } });
    draw();
    assert.equal(drawn.held.at(-1)?.color, "#ff08ff");
    await ask({ act: [["the-row", "on_click", {}]] });
    assert.deepEqual(pressed, [from.get(list)]);
  } finally { rmSync(shared, { recursive: true, force: true }); }
});

test("each thing to line up is in a scene there is", () => {
  for (const [what, places] of SAME) for (const [where, scene] of places) assert.ok(SCENES[scene], `${what}, ${where}: no scene ${scene}`);
});

test("a marked photo says where each thing is, also with one inside another", () => {
  const width = 8, height = 6, data = Buffer.alloc(width * height * 4, 20);
  const fill = (color, x, y, w, h) => { for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) data.writeUInt32BE(parseInt(`${color.slice(1)}ff`, 16), ((y + dy) * width + x + dx) * 4); };
  fill(colorOf(0), 1, 1, 6, 4);
  fill(colorOf(1), 3, 2, 2, 2);
  assert.deepEqual(boxesIn({ width, height, data }, [colorOf(0), colorOf(1), colorOf(2)]), [[1, 1, 6, 4], [3, 2, 2, 2], null]);
});

test("an id is filled in with the demo's folder and sessions", () => {
  const ls = { spaces: [{ tabs: [{ terminals: [{ name: "nav-flicker", terminal: "t3" }] }] }] };
  assert.equal(filled("needs-{docs}/plan.md of {nav-flicker} and {gone}", { work: "/w", ls }), "needs-/w/home/docs/plan.md of t3 and {gone}");
});
