// The page of parts names real things: every shared part that draws is on it, and the finder reads a marked photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { focus_handle, loadMod, text, theme } from "../test/fake-host.mjs";
import { SAME, SCENES, boxesIn, colorOf, filled } from "./same.mjs";

const at = (path) => new URL(path, import.meta.url);

// What draws but is shown by a real screen instead, further up the page.
const LEFT_OUT = { "open-menu.js": "the right-click menus", "dialog.js": "the question before a space closes", "sessions.js": "the session picker over Changes and Files", "scroll-bar.js": "any long list, with the pointer on it", "row-views.js": "nothing, it only holds each row in a view of its own", "keep-typing.js": "nothing, it draws a box nobody sees", "tab-strip.js": "the tabs at the top with more than fit", "inbox-cards.js": "a row of the Inbox, with the pointer on it", "float-bar.js": "a doc with a question, scrolled down", "page-bar.js": "the row over a page", "page-buttons.js": "the top of the sidebar" };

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
  for (const [name, says] of [["controls", /Icon button/], ["rows", /Check, and a swap/], ["boxes", /Its story/]]) { page.page = name; assert.match(text(page.render(cx)), says); }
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
