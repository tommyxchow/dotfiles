import assert from "node:assert/strict";
import { find, host, loadMod } from "./fake-host.mjs";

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

// The second copy of Docs Herdr starts with the props the page handed it.
export async function overlay({ cx }) {
  const at = host.ran.findLastIndex(([name]) => name === "openOverlay");
  assert.ok(at >= 0, "the pair opened over the window");
  const spec = host.ran[at][1];
  assert.deepEqual(spec.at, { x: 0, y: 0 });
  host.state.props = { ...spec.props, overlay: `overlay-${at + 1}` };
  const docs = await openDocs(cx);
  docs.width = 1400;
  docs.height = 900;
  docs.aloneTick(cx);
  const draw = () => docs.render(cx);
  return { docs, draw, at: (id) => find(draw(), id) };
}
