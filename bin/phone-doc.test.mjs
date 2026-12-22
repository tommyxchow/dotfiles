import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fileName, inline, pageFor, phoneDoc } from "./phone-doc.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "phone-doc.mjs");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "phone doc, test-"));
after(() => fs.rmSync(home, { recursive: true, force: true }));

const docs = path.join(home, "docs"), out = path.join(docs, "phone");
const write = (name, text) => { const file = path.join(home, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const body = (text, name = "docs/a task/plan.md") => { const { html, warnings } = pageFor(write(name, `# Plan\n\n${text}`), { docs }); return { html: html.slice(html.indexOf("</h1>") + 5), warnings }; };

// A picture of random dots, which nothing can pack smaller but a JPEG.
function dots(side) {
  const b = Buffer.alloc(54 + side * side * 4);
  b.write("BM"); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(side, 18); b.writeInt32LE(side, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(32, 28);
  for (let i = 54, seed = 1; i < b.length; i++) b[i] = (seed = (seed * 16807) % 2147483647) & 255;
  return b;
}
// The pages of a PDF, as each one's width and height in points, and how many pictures it holds.
function read(file) {
  const pdf = fs.readFileSync(file, "latin1");
  return { bytes: pdf.length, pages: [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]), images: (pdf.match(/\/Subtype \/Image/g) ?? []).length };
}

test("each kind of block is drawn as what it is", () => {
  const { html } = body([
    "Verdict: needs you: pick one.", "Words with **bold**, *slant*, `a <b> c` and [a site](https://example.com/a_b).",
    "- One\n  - Under one\n- Two", "3. Three\n4. Four", "- [x] Done", "> Quoted", "| Name | Cost |\n|---|---|\n| 1a | 2 \\| 3 |", "```js\nif (a < b) go();\n```",
  ].join("\n\n"));
  for (const part of [
    '<b class="needs">Needs you</b>: pick one.', "<b>bold</b>", "<i>slant</i>", "<code>a &lt;b&gt; c</code>", '<a href="https://example.com/a_b">a site</a>',
    "<li>One<ul><li>Under one</li></ul></li>", '<ol start="3"><li>Three</li>\n<li>Four</li></ol>', "☑", "<blockquote><p>Quoted</p></blockquote>",
    "<th>Cost</th>", '<span class="col">Cost</span>2 | 3</td>', "if (a &lt; b) go();",
  ]) assert.ok(html.includes(part), `${part}\nin\n${html}`);
});

test("code on a bullet's own line, and code set in by four, stay code", () => {
  const { html } = body("- ```sh\n  - *not* a list\n  ```\n\nWords:\n\n    *not* slanted\n      deeper");
  assert.match(html, /<li><pre[^>]*>- \*not\* a list<\/pre><\/li>/);
  assert.match(html, /<p>Words:<\/p><pre[^>]*>\*not\* slanted\n {2}deeper<\/pre>/);
});

test("what only looks like a mark stays as written, and a link to a file is its words", () => {
  assert.equal(inline("snake_case_name, 2 * 3 * 4, \\*this\\* and <slug>"), "snake_case_name, 2 * 3 * 4, *this* and &lt;slug&gt;");
  assert.equal(inline('<summary of it> <div align="center">in</div>'), "&lt;summary of it&gt; in");
  assert.equal(inline("[the plan](../plan.md) and [run](javascript:go)"), "the plan and run");
  assert.equal(inline('<script>x</script> <img src="https://example.com/x.png">'), "&lt;script&gt;x&lt;/script&gt; ");
});

test("a question's options carry its number, and only the pick is marked", () => {
  const { html } = body("## 38. Which font?\n\n- **a. Allo.** Recommended: it's yours.\n- **b. Figtree.** Recommended, if it rains: no.\n\n**Q7. Which size?**\n\n- **Q7a (recommended): 17.** Reads well.\n- **Q7b: 15.** Smaller.");
  const options = [...html.matchAll(/<div class="choice( pick)?">.*?<span class="id">(\w+)<\/span><b>(.*?)<\/b>/g)].map(([, pick, id, name]) => `${id} ${name}${pick ? " *" : ""}`);
  assert.deepEqual(options, ["38a Allo. *", "38b Figtree.", "Q7a 17. *", "Q7b 15."]);
  assert.ok(html.includes("<p>It's yours.</p>"));
});

test("a question named by a letter or by nothing still draws its choices", () => {
  const { html } = body("### aw. What does it do?\n\n- **a. Keep it.** Recommended: yes.\n- **b. Not.** No.");
  assert.deepEqual([...html.matchAll(/class="id">(\w+)/g)].map((m) => m[1]), ["a", "b"]);
});

// What counts as a question is Docs' own reader, so these are only that its answers reach the page.
test("a lettered list that isn't the question's own never takes its number", () => {
  const ids = (text) => [...body(text).html.matchAll(/class="id">(\w+)/g)].map((m) => m[1]);
  const two = "- **a. X.** Y.\n- **b. Z.** W.";
  assert.deepEqual(ids(`## 38. Which font?\n\n${two}\n\n### Built this way\n\n${two}\n\n## 39. Size?\n\n${two}`), ["38a", "38b", "39a", "39b"]);
  assert.deepEqual(ids(`## 38. Which font?\n\n1. **Speed.** Both load fast.\n2. **Price.** Both are free.\n\n${two}`), ["38a", "38b"]);
  assert.deepEqual(ids("**TL;DR**\n\n- **40a.** Darker.\n- **41a.** Smaller."), []);
  assert.deepEqual(ids("## 4. Push?\n\nAlready built, so this is only whether it goes out.\n\n- **a. Push.** Recommended: it's green.\n- **b. Wait.** It stays local. Instead you'd try it first."), ["4a", "4b"]);
});

test("text under an item is told from code by how far its own words are set in", () => {
  const { html } = body("- **a. Now.** Yes.\n\n## 4. Push?\n\n- **a. Now.** Recommended: green and it\n  wraps here.\n\n    More on *it*.\n- **b. Later.** No.\n\n## Lists\n\n- One\nwraps\n\n    more *x*\n- Run:\n\n      npm *i* a\n      npm b\n- Tabbed\n\n\tmore *y*");
  for (const part of ["More on <i>it</i>.</p>", "more <i>x</i></p>", "more <i>y</i></p>"]) assert.ok(html.includes(part), `${part}\nin\n${html}`);
  assert.match(html, /Run:<pre[^>]*>npm \*i\* a\nnpm b<\/pre>/);
});

test("the rest of an option, and a fence set in to show one, are drawn as what they are", () => {
  const { html } = body("## 4. Push?\n\n- **a. Now.** Recommended: green.\n\n    More on *it*.\n- **b. Later.** No.\n\nWrite it as:\n\n    ```js\n    go()\n    ```");
  assert.ok(html.includes("<p>More on <i>it</i>.</p>"), html);
  assert.match(html, /<pre[^>]*>```js\ngo\(\)\n```<\/pre>/);
});

test("a picture goes in from ~/docs and from beside the doc, and nowhere else", () => {
  for (const name of ["docs/other/there.bmp", "repo/pics/beside.bmp", "secret.bmp"]) write(name, dots(2));
  const goes = (src, doc = "repo/notes.md") => { const { html, warnings } = body(`![Shown](${src})`, doc); return html.includes("<img") ? "in" : warnings[0]; };
  assert.equal(goes("pics/beside.bmp"), "in");
  assert.equal(goes("../docs/other/there.bmp"), "in");
  assert.match(goes("../secret.bmp"), /^left out a picture, outside/);
  assert.match(goes("//example.com/share/x.png"), /outside/);
  assert.match(goes("nope.png"), /not found: nope\.png$/);
  fs.symlinkSync(path.join(home, "secret"), path.join(home, "repo", "way-out"), "junction");
  write("secret/x.bmp", dots(2));
  assert.match(goes("way-out/x.bmp"), /behind a link/);
  const cell = body("| ![Top](pics/beside.bmp) | After |\n|---|---|\n| ![B](pics/beside.bmp) | ![A](nope.png) |", "repo/notes.md");
  assert.ok(/<img [^>]*alt="B">/.test(cell.html) && /<th><img [^>]*alt="Top">/.test(cell.html) && cell.html.includes('<span class="col">Top</span>') && cell.html.includes("missing here: A") && cell.warnings.length === 1);
  assert.ok(body("![Shown](nope.png)").html.includes("A picture is missing here: Shown"));
});

test("words after a picture in their sentence don't start with its full stop", () => {
  assert.ok(body("- Done, see (![Shot](nope.png)): it works.").html.endsWith("<p>It works.</p></section></body></html>"));
});

test("a web picture is only a link, so nothing is fetched", () => {
  const { html } = body("![Chart](https://example.com/x.png)");
  assert.ok(html.includes('<a href="https://example.com/x.png">Chart</a>') && !html.includes("<img"));
});

test("a title becomes a name both systems take", () => {
  assert.equal(fileName('Docs: the "top" card?'), "Docs the top card");
  assert.equal(fileName("CON"), "Doc CON");
  assert.equal(fileName("..."), "Doc");
});

// The rest open a real headless Chrome, which both CI runners have.
test("a table's pictures are in the PDF, whichever row they're in", async () => {
  for (const name of ["a", "b (1)"]) write(`docs/pairs/${name}.bmp`, dots(20));
  const pictures = async (text) => read((await phoneDoc(write("docs/pairs/plan.md", `# Pairs\n\n${text}`), { docs, out })).to).images;
  const [top, rule, words] = ["| ![Before](a.bmp) | ![After](<b (1).bmp>) |", "|---|---|", "| Old look | New look |"];
  const inRow = await pictures([words, rule, top].join("\n"));
  assert.ok(inRow > 0);
  assert.equal(await pictures([top, rule, words].join("\n")), inRow);
  assert.equal(await pictures([top, rule].join("\n")), inRow);
  assert.ok(body("| ![After](<b (1).bmp>) | X |\n|---|---|\n| 1 | 2 |").html.includes('<span class="col">After</span>1'));
});

test("a doc in a folder with spaces and a comma is one page, picture included", async () => {
  write("docs/a task, two/shot one.bmp", dots(40));
  const { to, warnings } = await phoneDoc(write("docs/a task, two/plan, final.md", "# Plan: one, two\n\n![A shot](<shot one.bmp>)\n\nWords."), { docs, out });
  assert.deepEqual([to, warnings], [path.join(out, "Plan one, two.pdf"), []]);
  const { pages, images } = read(to);
  assert.equal(pages.length, 1);
  assert.equal(pages[0][0], 324); // 432 pixels.
  assert.ok(images > 0);
});

test("a very tall doc is cut into pages a PDF can hold", async () => {
  const part = (i) => `## Part ${i}\n\n${"Some words that fill a few lines on a phone. ".repeat(20)}`;
  const long = `\`\`\`\n${"line\n".repeat(1500)}\`\`\``; // One piece taller than a page.
  const { to } = await phoneDoc(write("docs/tall/plan.md", `# Tall\n\n${Array.from({ length: 70 }, (_, i) => part(i)).join("\n\n")}\n\n## Long\n\n${long}`), { docs, out });
  const { pages } = read(to);
  assert.ok(pages.length > 2 && pages.every(([, height]) => height <= 14400), JSON.stringify(pages));
  assert.ok(pages[0][1] < 14400, "the first page ends at a heading, not where the paper does");
  // What follows a piece taller than a page starts a page of its own size.
  const after = await phoneDoc(write("docs/tall/long.md", `# Long\n\n${long}\n\n## After\n\nWords.`), { docs, out });
  assert.ok(read(after.to).pages.at(-1)[1] < 500, JSON.stringify(read(after.to).pages));
});

test("a file over the limit gets smaller pictures, and one Chrome can't read is said", async () => {
  write("docs/big/dots.bmp", dots(700));
  for (const name of ["broken", "torn"]) write(`docs/big/${name}.png`, "not a picture");
  const file = write("docs/big/plan.md", "# Big\n\n![Dots](dots.bmp)\n\n![Broken](broken.png)\n\n![Torn](torn.png)");
  const full = await phoneDoc(file, { docs, out }), whole = read(full.to).bytes;
  assert.match(full.warnings.join(), /read: Broken,.*read: Torn$/);
  const small = await phoneDoc(file, { docs, out, most: whole * 0.7 });
  assert.ok(read(small.to).bytes <= whole * 0.7);
  assert.equal(small.warnings.length, 2);
});

test("a picture shown twice counts once toward the limit, as it does in the PDF", () => {
  write("docs/twice/a.png", "a".repeat(300)); write("docs/twice/b.png", "b".repeat(30));
  const { pictures } = pageFor(write("docs/twice/plan.md", "# Twice\n\n![A](a.png)\n\n![B](b.png)\n\n![A again](a.png)"), { docs });
  assert.equal(pictures, 330);
});

test("no Chrome, no file and no doc are one plain line each", () => {
  const run = (args, env = {}) => { const { status, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home, ...env } }); return [status, stderr]; };
  assert.deepEqual(run([]), [2, "usage: phone-doc <doc.md>\n"]);
  const [status, said] = run([path.join(home, "gone.md")]);
  assert.equal(status, 1);
  assert.match(said, /^phone-doc: ENOENT[^\n]*gone\.md'\n$/);
  assert.match(run([write("docs/x.md", "# X")], { CHROME_PATH: path.join(home, "no-chrome") })[1], /^phone-doc: couldn't start [^\n]*no-chrome[^\n]*\n$/);
});

test("a computer with no Chrome says to install it", () => assert.rejects(phoneDoc(write("docs/x.md", "# X"), { docs, out, chrome: null }), /^Error: No Chrome found\. Install Chrome/));
