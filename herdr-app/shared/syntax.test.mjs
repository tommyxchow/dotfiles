// The colors of HTML, SQL, Lua and Markdown in Changes, the Reader and docs, as Files has them.
// node --test herdr-app/shared/syntax.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { goesOn, syntaxFor, tokenize } from "./syntax.js";

// Each line's colored pieces as "kind:words", without the plain ones. Also holds the quick look at a line to what coloring it says.
const read = (family, ...lines) => {
  let inBlock = false;
  return lines.map((line) => {
    const { tokens, inBlock: next } = tokenize(line, family, inBlock);
    assert.equal(tokens.map(({ text }) => text).join(""), line);
    assert.equal(goesOn(line, family, inBlock), next, line);
    inBlock = next;
    return tokens.filter(({ kind }) => kind !== "plain").map(({ kind, text }) => `${kind}:${text.trim()}`);
  });
};

test("each of these files has rules of its own", () => {
  const files = ["page.html", "a/icon.svg", "pom.xml", "query.sql", "init.lua", "README.md", "html", "sql"];
  assert.deepEqual(files.map(syntaxFor), ["html", "html", "html", "sql", "lua", "markdown", "html", "sql"]);
});

test("HTML colors its values, comments and entities, and leaves the words between tags alone", () => {
  assert.deepEqual(
    read(
      "html",
      "<div class=\"card\" id='a' hidden>",
      "  Don't delete the last 3 &amp; go",
      "<!-- a note",
      "  over lines --> <b>if</b>",
      '<svg viewBox="0 0 24 24"><!-- one --></svg>',
    ),
    [
      ['string:"card"', "string:'a'"],
      ["constant:amp"],
      ["comment:<!-- a note"],
      ["comment:over lines -->"],
      ['string:"0 0 24 24"', "comment:<!-- one -->"],
    ],
  );
});

test("SQL colors its words in capitals or not, and a quote or a backslash in a string doesn't end it wrong", () => {
  assert.deepEqual(
    read(
      "sql",
      "-- a note",
      "SELECT count(*) FROM users WHERE name = 'it''s' AND age > 21 -- why",
      "create table t (done boolean default false); /* one",
      "still */ select 'C:\\' as path",
      "select a - b, a-b / 2",
    ),
    [
      ["comment:-- a note"],
      [
        "keyword:SELECT",
        "function:count",
        "keyword:FROM",
        "keyword:WHERE",
        "string:'it''s'",
        "keyword:AND",
        "number:21",
        "comment:-- why",
      ],
      [
        "keyword:create",
        "keyword:table",
        "function:t",
        "keyword:boolean",
        "keyword:default",
        "constant:false",
        "comment:/* one",
      ],
      ["comment:still */", "keyword:select", "string:'C:\\'", "keyword:as"],
      ["keyword:select", "number:2"],
    ],
  );
});

test("Lua colors its words, and both kinds of comment", () => {
  assert.deepEqual(
    read("lua", 'local s = "a" -- end', "if not s then return nil end", "--[[ long", "note ]] print(s, 42)", "a - b"),
    [
      ["keyword:local", 'string:"a"', "comment:-- end"],
      ["keyword:if", "keyword:not", "keyword:then", "keyword:return", "constant:nil", "keyword:end"],
      ["comment:--[[ long"],
      ["comment:note ]]", "function:print", "number:42"],
      [],
    ],
  );
});

test("Markdown colors headings, marks, code and addresses, and a fence that only ends one doesn't turn the rest around", () => {
  assert.deepEqual(
    read(
      "markdown",
      "# A title",
      "Some **bold**, `code` and [a link](https://example.com/a).",
      "- one",
      "> said",
      "```js",
      "const a = 1; # not a title",
      "```",
      "plain again",
      "```",
      "still plain",
    ),
    [
      ["keyword:# A title"],
      ["keyword:**bold**", "string:`code`", "function:https://example.com/a"],
      ["keyword:-"],
      ["comment:> said"],
      ["string:```", "constant:js"],
      ["string:const a = 1; # not a title"],
      ["string:```"],
      [],
      ["string:```"],
      [],
    ],
  );
});
