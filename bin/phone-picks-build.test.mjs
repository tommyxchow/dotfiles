import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { phonePicks, PHONES, report } from "./phone-picks.mjs";
import { home, test, TRIP } from "./phone-picks.fixture.mjs";

test("a doc becomes a page, and what's printed says where it goes, before and after there is one", async () => {
  const docs = path.join(home, "docs"),
    doc = path.join(docs, "Picks.md"),
    folder = path.join(home, "a session's own"),
    out = path.join(folder, "picks.html"),
    address = path.join(home, "picks-page");
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(doc, `# Picks for the trip\n\n${TRIP}`);
  const made = await phonePicks(doc, { docs, folder: path.relative(process.cwd(), folder) });
  assert.deepEqual(
    [made.wrong, made.warnings, fs.existsSync(out)],
    [[], ["left out a picture, not found: maps.svg"], true],
  );
  assert.match(report(made, address), /^new: no page yet\./m);
  fs.writeFileSync(address, "https://example.com/page\n");
  assert.equal(
    report(made, address),
    `attach: ${out} as index.html\ntitle: Phone picks\nupdate: https://example.com/page\nread: once “done” is typed in the chat, get_artifact on that address gives the slug db_get needs for picks/now, and done.round there has to be ${made.round}\nlink: **[Answer 3 questions (about a minute)](https://example.com/page)**`,
  );
  assert.match(fs.readFileSync(out, "utf8"), new RegExp(`"round":"${made.round}"`));
  // Every phone was tried just above, and doing it again came close to this test's minute on GitHub's Windows.
  const again = await phonePicks(doc, { docs, folder, phones: [PHONES[0]] });
  assert.notEqual(again.round, made.round, "the same doc sent twice is two rounds");
});
