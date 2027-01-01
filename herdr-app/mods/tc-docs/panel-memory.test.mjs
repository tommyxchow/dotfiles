// Node and Herdr charge different amounts for the same objects. On GitHub count the data
// a start keeps instead. Allow about 10% over the measured sizes for these inputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

// Close to six million characters, 22,000 words, 280,000 word/document pairs and
// 800,000 distinct neighbouring pairs. Repeating one paragraph makes search look tiny.
function library() {
  const words = Array.from({ length: 21769 }, (_, i) => {
    const letters = i.toString(26).replace(/[0-9a-p]/g, (c) => String.fromCharCode(97 + parseInt(c, 26)));
    return letters.padStart(4, "a") + (i % 2 ? "x" : "");
  });
  const files = new Map();
  for (let i = 0; i < 588; i++) {
    const page = [`# Work ${i}${i < 350 ? " ✨" : ""}`];
    for (let k = 0; k < (i < 155 ? 4 : 3); k++) page.push(`![Sample](shot-${k}.png)`);
    for (let j = 0; j < (i < 260 ? 51 : 50); j++) {
      const stride = j >= 16 && j % 4 ? 13 + j * 2 : 13;
      const line = Array.from(
        { length: j % 6 ? 41 : 7 },
        (_, k) => words[(i * 479 + ((j * 97 + k * stride) % 470)) % words.length],
      );
      page.push((j % 6 ? "" : "## ") + line.join(" ") + (j % 3 ? "" : " more"));
    }
    files.set(`/fake/home/docs/work-${i}/plan.md`, page.join("\n\n") + "\n");
  }
  return files;
}

test("a normal start indexes the library and its pictures with every page still closed", async (t) => {
  const files = library(),
    stdout = [...files].map(([path, text]) => `1700000000000 ${text.length} ${path}`).join("\n");
  host.reset({
    appHome: tempFolder("panel-memory-"),
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => files.get(path) ?? null,
    exec: async () => ({ code: 0, stdout, stderr: "" }),
  });
  const codes = ["TC_STORE_CODE", "TC_DOCS_CODE", "TC_WORDS_CODE"];
  for (const key of codes) globalThis[key] = "library";
  globalThis.TC_CARRIES_ON = true;
  t.after(() => {
    for (const key of [...codes, "TC_CARRIES_ON", "tcCarriesOn"]) delete globalThis[key];
  });
  const store = await loadMod("tc-docs/store.js"),
    { learnSizes } = await loadMod("tc-docs/doc-pictures.js"),
    rest = async () => {};
  store.holdDocs();
  const docs = await store.loadDocs(rest);
  await store.readyWords(docs, rest);
  // Sizes are already known, as on a start with the pictures ready on disk.
  for (const path of files.keys())
    for (let i = 0; i < 4; i++) globalThis.tcDocPictures.sized.add(path.replace("plan.md", `shot-${i}.png`));
  await learnSizes(docs, rest);
  const index = store.wordsOfDocs(),
    { asText } = globalThis.tcCarriesOn.get("docs.saved").ref.deref(),
    packed = docs.map((doc) => asText.get(doc)?.()).filter(Boolean),
    pairs = index.all.reduce((sum, one) => sum + one.sides.length, 0),
    postings = index.all.reduce((sum, one) => sum + one.own.length, 0),
    blocks = packed.reduce((sum, text) => sum + Buffer.byteLength(text), 0),
    lists = index.where.reduce((sum, list) => sum + list.length * (typeof list === "string" ? 2 : 8), 0);
  t.diagnostic(JSON.stringify({ pages: packed.length, words: index.names.length, pairs, postings, blocks, lists }));
  assert.equal(docs.length, 588);
  assert.equal(index.size, 588);
  assert.equal(packed.length, 588);
  assert.equal(docs.flatMap((doc) => doc.pictureSources).length, 1919);
  assert.ok(index.names.length >= 21000 && postings >= 265000);
  // Both lookups have one 32-bit number per word, with room to double.
  assert.ok(index.shapes.byteLength + index.letters.byteLength < index.names.length * 16);
  assert.ok(pairs >= 750000 && pairs < 900000);
  assert.ok(lists < 650000);
  assert.ok(blocks < 1650000);
  assert.ok(docs[0].blocks.length > 50);
  assert.equal(docs.filter((doc) => asText.get(doc)?.()).length, 587);
});

test("eight days of Activity keep the parsed lines and at most 1 KB of comparison keys", async (t) => {
  host.reset({});
  const { LogReader } = await loadMod("../shared/activity-view.js"),
    log = new LogReader(8);
  let bytes = 0;
  for (let day = 1; day <= 8; day++) {
    const at = `2026-05-0${day}T12:00:00Z`,
      lines = Array.from({ length: 1200 }, (_, i) =>
        JSON.stringify({ id: `${day}-${i}`, at, title: `Work ${i}`, more: `${i} ${"An entry. ".repeat(57)}` }),
      ),
      text = `${lines.join("\n")}\n`;
    bytes += text.length;
    assert.equal((await log.linesOf(`${day}.jsonl`, null, text)).length, lines.length);
  }
  const days = [...log.held.read.values()],
    keys = days.reduce((sum, day) => sum + (day.text?.length ?? 0) + (day.digest?.length ?? 0), 0);
  t.diagnostic(JSON.stringify({ bytes, keys }));
  assert.ok(bytes > 6000000);
  assert.equal(days.length, 8);
  assert.ok(days.every((day) => !day.words && day.whole.length === 1200));
  assert.ok(keys <= 1024);
});
