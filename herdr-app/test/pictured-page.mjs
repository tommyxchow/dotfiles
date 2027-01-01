// Docs on a doc with one picture, whose size is known, for the tests of what's marked on it.

import { find, host, text } from "./fake-host.mjs";
import { KEY, kept, open, settle } from "./doc-page.mjs";

export const SIZE = { width: 1000, height: 500 };
export const BODY = "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\n![The page](page.png)\n\nWords under it.\n";
// The page on a doc with one picture, whose size is known, and a comment on a spot of it for each of `notes`.
export async function pinned(notes = [], from = {}) {
  const page = await open({ body: BODY, ...from }),
    { docs, cx } = page;
  docs.height = 900;
  docs.onScreen = () => host.state.window.visible !== false; // In the tab you look at.
  const ready = () =>
    docs.images.set(`${KEY}|page.png`, { hash: docs.doc().hash, path: "docs-images/page.png", size: SIZE });
  docs.imageOf = ({ src }) => ({ path: `docs-images/${src}`, size: SIZE });
  ready();
  const at = page.part("The page"),
    pin = (note, x, y, more = {}) =>
      page.pin("The page", { x, y, of: [SIZE.width, SIZE.height], src: "page.png", ...more }, note);
  notes.forEach((note, i) => pin(note, 100 + 100 * i, 200));
  const idOf = (words) => kept().list.find((c) => c.text === words).id,
    draw = () => docs.render(cx),
    rest = (id, name = "small-pin") => {
      draw();
      const { cards } = docs.pinCards,
        pin = `${name}-${id}`;
      if (!page.has(`row-${pin}`)) return null;
      page.at(`row-${pin}`).handlers.on_hover(true, cx);
      if (!cards.on) return null;
      cards.warm = true;
      return find(draw(), `${pin}-inside`);
    },
    leave = () => {
      docs.pinCards.cards.reset();
      draw();
    },
    send = async () => {
      await page.click("answers-send");
      await settle(6);
    },
    answer = (words, reply) => page.says(`reply=${idOf(words)}@t22 ${reply}`),
    numberOn = (start, words) => {
      const el = find(draw(), `number-${start}-${idOf(words)}`);
      return el && text(el);
    };
  return { ...page, ready, seat: at, pin, idOf, draw, rest, leave, send, answer, numberOn };
}
