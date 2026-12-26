import assert from "node:assert/strict";
import { loadMod } from "./fake-host.mjs";

// A page starts with the previous test's list, which can even have the right length.
// Wait for the load init starts, without asking for a second one.
export async function openDocs(cx) {
  const { default: Docs } = await loadMod("tc-docs/main.js");
  class Page extends Docs {
    load(...args) {
      return (this.loaded = super.load(...args));
    }
  }
  const docs = new Page();
  docs.init(null, cx);
  docs.born = Infinity;
  docs.pieces.ahead = Infinity;
  assert.ok(await docs.loaded, docs.error);
  return docs;
}
