import assert from "node:assert/strict";
import { PHONES } from "./phone-picks.mjs";
import { open, test, TRIP } from "./phone-picks.fixture.mjs";

test("while a note is typed after Done, a save that fails says so above the keyboard", async () => {
  for (const phone of PHONES.filter((x) => !x.desktop)) {
    const p = await open(TRIP, { phone });
    await p.pick("a");
    await p.press("#list");
    await p.next();
    await p.saved();
    await p.press('.row[data-i="0"]');
    await p.js("window.failing = true");
    await p.js('document.getElementById("note").focus()');
    await p.type("only the slow one");
    await p.until('document.getElementById("unsaved").textContent !== ""');
    await p.js("new Promise((done) => setTimeout(done, 600))"); // The page scrolls to the note.
    const { top, bottom, keys } = await p.js(
      `(() => { const r = document.getElementById("unsaved").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, keys: innerHeight - ${phone.keys} }; })()`,
    );
    assert.ok(bottom > top && top >= 0 && bottom <= keys, `${phone.name}: ${JSON.stringify({ top, bottom, keys })}`);
    assert.equal(await p.says("#unsaved"), "Not saved, so don't type “done” yet.");
    // Going back into a long note shows it too, before anything is typed.
    await p.type("a longer note that goes on and on ".repeat(6));
    await p.js('document.getElementById("note").blur()');
    await p.until('!document.documentElement.classList.contains("typing")');
    await p.js(
      'document.getElementById("main").scrollTop = 0; document.getElementById("note").focus({ preventScroll: true })',
    );
    await p.js("new Promise((done) => setTimeout(done, 900))");
    const back = await p.js('document.getElementById("unsaved").getBoundingClientRect().bottom');
    assert.ok(back <= keys, `${phone.name}: ${back} is under the keyboard at ${keys}`);
  }
});
