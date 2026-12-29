import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { host, kids, loadMod, style, theme } from "./fake-host.mjs";

test("a heading sits closer to the paragraph it introduces, with a step down for a subheading", async () => {
  const { drawPiece, spaceAround } = await loadMod("../shared/page.js");
  const paragraph = { kind: "text", text: "The bookshop ships on Friday." };
  const sizes = ["h2", "h3"].map((kind) => {
    const blocks = [paragraph, { kind, text: "At the warehouse" }, paragraph];
    const head = drawPiece(theme(), kind, blocks, 1, { column: 640 }, {});
    const above = spaceAround(blocks, 0)[1] + style(head, "pt");
    const below = style(head, "pb") + spaceAround(blocks, 2)[0];
    assert.ok(above > below, kind);
    assert.equal(style(head, "font_semibold"), true);
    return style(head, "text_size");
  });
  assert.ok(sizes[0] > sizes[1]);
});

test("the reader and its loading lines follow each font's paragraph size and spacing", async () => {
  const { drawPiece } = await loadMod("../shared/page.js");
  const { pageBars } = await loadMod("../shared/waits.js");
  const blocks = [{ kind: "text", text: "The bookshop ships on Friday." }];
  const room = { column: 640, left: 0 };
  try {
    for (const [font, size, line] of [
      ["literata", 17, 1.6],
      ["merriweather", 16, 1.7],
      ["roboto", 16, 1.6],
      ["allo", 16, 1.6],
    ]) {
      host.reset({ layoutOptions: { reading_font: font } });
      const words = drawPiece(theme(), font, blocks, 0, room, {});
      assert.equal(style(words, "text_size"), size, font);
      assert.equal(style(words, "line_height"), line, font);
      const first = kids(pageBars(theme(), room))[2];
      assert.equal(style(kids(first)[0], "h"), Math.round(size * line), font);
    }
  } finally {
    host.reset({});
  }
});

test("the loading title reserves the reader's first line on either side of the narrow layout", async () => {
  const { pageBars } = await loadMod("../shared/waits.js");
  const { titleSize } = await loadMod("../shared/page.js");
  const { titleLine } = await loadMod("../shared/look.js");
  for (const column of [559, 560]) {
    const [title] = kids(pageBars(theme(), { column, left: 0 }));
    assert.equal(style(title, "h"), Math.round(titleSize(column) * titleLine));
  }
});

// Catch the panel's own sizes even when they're named locally or picked by a condition.
// A size passed in from the page (or the terminal) has to stay variable.
function handwritten(source) {
  const code = source.replace(/\/\/[^\n]*/g, "");
  const local = new Set([...code.matchAll(/\b(\w+)\s*=\s*\d+(?:\.\d+)?\s*[,;]/g)].map(([, name]) => name));
  const literal = (value) => /(?:^|[?:+\-*/])\s*\d/.test(value) || local.has(value.trim());
  for (const [, name, yes, no] of code.matchAll(/\b(\w+)\s*=(?!=)\s*[^;,\n?]+\?\s*(\w+)\s*:\s*(\w+)\s*[,;]/g)) {
    if (literal(yes) || literal(no)) local.add(name);
  }
  const explicit = [
    ...code.matchAll(
      /\.(?:font_(?:black|(?:extra)?(?:bold|light)|medium|normal|semibold|thin|weight)|text_(?:xs|sm|base|lg|\d*xl))\s*\([^)]*\)/g,
    ),
    ...code.matchAll(/\bsize:\s*\d+(?:\.\d+)?,\s*line:/g),
  ];
  // Look at just the size argument. Icon boxes, line heights and widths can all be numbers.
  const arg = String.raw`(?:[^(),\[]|\([^()]*\)|\[[^\]]*\])*`;
  const sizes = [
    ...code.matchAll(new RegExp(`\\.text_size\\s*\\((${arg})\\)`, "g")),
    ...code.matchAll(new RegExp(`\\b(?:figures|figuresPx|textPx|drawnPx|itemAt|titled)\\(${arg},(${arg})\\)`, "g")),
    ...code.matchAll(new RegExp(`\\b(?:centered|counted|this\\.number)\\(${arg},${arg},(${arg})[,)]`, "g")),
    // A chart's bar starts with an id. A loading bar takes the theme first.
    ...code.matchAll(new RegExp(`\\b(?:bar|wordBar)\\(t,${arg},(${arg})[,)]`, "g")),
  ];
  return [...explicit, ...sizes.filter(([, value]) => literal(value))].map(([call]) => call);
}

test("panels take their text sizes and weights from shared/look.js", () => {
  for (const call of [
    ".font_medium()",
    ".font_weight(550)",
    ".text_lg()",
    ".text_size(12.5)",
    ".text_size(big ? 22 : 18)",
    ".text_size(LEAD)",
  ])
    assert.deepEqual(handwritten(`const LEAD = 14; div()${call}`), [call]);
  assert.deepEqual(handwritten("div().text_size(typeSize.body).map(textStyle.name).size(14)"), []);
  assert.deepEqual(
    handwritten("const LINE = 13; const say = (px) => bar(px === TEXT ? WORDS : LINE); div().text_size(px)"),
    [],
  );
  assert.deepEqual(handwritten('const TALL = 36; bar("now", ({ share }) => share, TALL, 1)'), []);
  for (const code of [
    "div().text_size(short() ? 14 : 16)",
    "const HEAD = tight ? 24 : 30; div().text_size(HEAD)",
    "softMarks(t, id, words, marks, { size: 16, line: 1.6, font: reading })",
    "figures(many, 13)",
    "figures(many, strong ? 14 : 13)",
    "figures(thousands(docs.length), 13)",
    "centered([...name][0]?.toUpperCase() ?? '?', 18, 10.5)",
    "const THEME = 24, NARROW = 20, size = time ? THEME : NARROW; div().text_size(size)",
    "titled(div(), room >= 640 ? 34 : 26)",
    "textPx(key, TEXT - 1)",
    "bar(t, title / 3, 16, 22)",
    "itemAt(doc.blocks[i], 14)",
    "counted(name, many, 14)",
    "counted('Older', older, 13)",
    "const UNDER = 11, UNDER_LINE = 13; this.number(t, one, UNDER)",
    "drawnPx(name, 14)",
    "wordBar(t, 22, 13, WORDS)",
  ])
    assert.ok(handwritten(code).length, code);

  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const files = globSync("{mods,shared}/**/*.js", { cwd }).map((file) => file.replaceAll("\\", "/"));
  assert.ok(files.includes("shared/look.js") && files.includes("mods/tc-docs/main.js"));
  const found = files.flatMap((file) => {
    if (file === "shared/look.js") return [];
    const source = readFileSync(`${cwd}/${file}`, "utf8");
    // Docs saves the title's width in hundredths of an em, independent of the eventual font size.
    const code = file === "mods/tc-docs/main.js" ? source.replace("drawnPx(it.title, 100) / 100", "") : source;
    return (
      handwritten(code)
        // Code follows the user's terminal weight, including when it's changed while the window is open.
        .filter((call) => !(file === "shared/code-font.js" && call === ".font_weight(weight)"))
        .map((call) => `${file}: ${call}`)
    );
  });
  assert.deepEqual(found, [], `${found.length} handwritten text styles, starting with ${found[0]}`);
});
