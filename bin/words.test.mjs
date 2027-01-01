// Tests for words.mjs, which makes the doc "Words you can say". Run: node --test bin/words.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allWords, save, skillWord, wordsIn } from "./words.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));

test("a rule gives its marked words, and only those", () => {
  const rules = `- **A tidy sorts the shelf**: when I say \`tidy\` or \`sort it\`, read
  \`docs/shelf.md\` and follow it.
- **Another rule** has no word, though it runs \`tidy\` and I say go.
- **\`send it\` posts the draft**: checks first. I say \`send it\` once it reads well.

| A second look, when I say \`look again\` | Opus |`;
  assert.deepEqual(wordsIn(rules), [
    { word: "tidy", means: "A tidy sorts the shelf." },
    { word: "sort it", means: "A tidy sorts the shelf." },
    { word: "send it", means: "Posts the draft." },
    { word: "look again", means: "A second look." },
  ]);
});

test("a marked word whose rule doesn't say what it gives is an error, not an empty line", () => {
  assert.throws(() => wordsIn("When I say `tidy`, read the file."), /`tidy`/);
});

test("a skill gives its name and the first sentence of its description", () => {
  const skill = "---\nname: shelf\ndescription: 'Sorts the user''s shelf. Use for books.'\n---\n";
  assert.deepEqual(skillWord(skill), { word: "shelf", means: "Sorts the user's shelf." });
});

test("the repo's own rules fill every group, with no word twice, on about one screen", () => {
  const groups = allWords(repo),
    words = groups.flatMap(([, list]) => list.map(({ word }) => word));
  for (const [name, list] of groups) assert.ok(list.length, `${name} is empty`);
  assert.equal(new Set(words).size, words.length, `a word is there twice: ${words.join(", ")}`);
  assert.ok(words.length <= 32, `${words.length} words are more than a screen`);
});

test("the page is written once, and again only when a word changed", () => {
  const docs = tempFolder("words-"),
    file = join(docs, "words-you-can-say", "plan.md");
  assert.equal(save(repo, docs), true);
  assert.equal(save(repo, docs), false);
  writeFileSync(file, readFileSync(file, "utf8").replace("`resync`", "`old word`"));
  assert.equal(save(repo, docs), true);
  assert.match(readFileSync(file, "utf8"), /`resync`/);
});
