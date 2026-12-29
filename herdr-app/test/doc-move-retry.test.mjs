import assert from "node:assert/strict";
import { test } from "node:test";
import { host, loadMod } from "./fake-host.mjs";
import { KEY, kept, open, settle } from "./doc-page.mjs";

host.reset({ shared: {} });
const { Comments } = await loadMod("tc-docs/comments.js");
const { ANSWERS, MOVED, answersTo, keyNow, say } = await loadMod("../shared/doc-answers.js");
const { COMMENTS } = await loadMod("../shared/doc-comments.js");

// Walk the real list loader. A second window can write before the next list.
test("walk a move across every write with new words and removals before retry", async (t) => {
  const to = KEY.replace("plan.md", "moved.md");
  const failures = [],
    stopped = Symbol("stopped");
  async function move(hook, cut) {
    const page = await open();
    await page.write("First", "Written before the move.");
    await page.write("Second", "Erase me later.");
    const id = kept().list[1].id;
    say({ key: KEY }, { key: "first" }, { words: "Before" });
    say({ key: KEY }, { key: "second" }, { words: "Replace" });
    page.files["moved.md"] = page.files["plan.md"];
    delete page.files["plan.md"];
    const writes = [];
    host[hook] = (key) => {
      if (![COMMENTS, ANSWERS, MOVED, "tc.docs", "tc.docs.listed"].includes(key)) return;
      writes.push(key);
      if (writes.length === cut) throw stopped;
    };
    try {
      await page.docs.load(page.cx);
    } catch (e) {
      if (e !== stopped) throw e;
    } finally {
      delete host[hook];
    }
    await settle(6);
    if (!cut) return writes;
    assert.ok(writes.length >= cut);
    const doc = { ...page.docs.doc(), key: keyNow(KEY) },
      comments = new Comments();
    comments.ready(doc);
    comments.remove(doc, id);
    comments.open(doc, 1);
    comments.input.set_value("Typed after the move.");
    comments.input.listeners.change({}, page.cx);
    comments.add(doc);
    say(doc, { key: "second" }, { words: "After" });
    page.files["other.md"] += "\nMore\n";
    await page.docs.load(page.cx);
    await settle(6);
    const next = { ...doc, key: to },
      said = answersTo(next).said;
    const actual = [
      keyNow(KEY),
      ...new Comments().take(next).map((c) => c.text),
      said.first?.words,
      said.second?.words,
    ];
    const expected = [to, "Written before the move.", "Typed after the move.", "Before", "After"];
    if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push([hook, writes[cut - 1], actual]);
  }
  const writes = await move("afterShared");
  assert.ok([COMMENTS, ANSWERS, MOVED, "tc.docs", "tc.docs.listed"].every((k) => writes.includes(k)));
  for (const hook of ["refuseShared", "afterShared"]) for (let at = 1; at <= writes.length; at++) await move(hook, at);
  t.diagnostic(`${writes.length * 2} stops: ${writes.join(", ")}`);
  assert.deepEqual(failures, []);
});
