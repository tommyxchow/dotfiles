// A question walk with a second copy of Docs over it. Keep our own list of the picks and pins that a press may send.
import { ASKS, HQ, KEY, NAV, kept, open, settle } from "./doc-page.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { overlay } from "./open-docs.mjs";

const body =
  ASKS.replace("Why we ask.", "## Look\n\n![Before: old](old.png) ![After: new](new.png)\n\nWords.") +
  "\n## 21. What next?\n\n- **a. Now.** Recommended: ready.\n- **b. Later.** It waits.\n";

export async function pairs(it, comments = false) {
  const { address, name } = it.some([HQ, NAV]),
    first = await open({ body, from: { address, name } }),
    { cx, files, sent } = first,
    { tell } = await loadMod("../shared/tell.js"),
    { TO_SEND } = await loadMod("../shared/home-data.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    { answersTo } = await loadMod("../shared/doc-answers.js"),
    picks = new Map(),
    pins = new Map(),
    problems = [];
  let page = first,
    large,
    under,
    question,
    word = 0,
    messages = 0,
    saves = 0;
  const sidebar = () => {
    const doc = page.docs.doc(),
      said = answersTo(doc).said;
    tell(TO_SEND, {
      at: Date.now(),
      asks: questionsIn(doc).map(({ key, id: number, title }) => ({
        id: `question ${doc.path}#${key}`,
        doc: KEY,
        path: doc.path,
        key,
        number,
        title,
        to: { name, address },
        pick: said[key]?.pick,
        answered: Boolean(said[key]?.pick),
        sent: Boolean(said[key]?.sent),
      })),
    });
  };
  const here = () => page.docs.touring()?.ask;
  const start = () => {
    page.docs.height = 900;
    sidebar();
    if (!page.docs.tour) page.docs.takes({ tour: true }, cx);
  };
  start();
  const act = {
    async pick() {
      if (large || !here() || picks.has(here().number)) return false;
      const { key, number } = here(),
        letter = it.some(["a", "b"]);
      if (!page.at(`choice-${key}-${letter}`)?.handlers.on_click) return false;
      page.docs.answers.turnedAt = 0;
      await page.click(`choice-${key}-${letter}`);
      picks.set(number, letter);
      sidebar();
      return `${number}${letter}`;
    },
    async skip() {
      if (large || !here() || !page.at("skip-question")?.handlers.on_click) return false;
      page.docs.answers.turnedAt = 0;
      await page.click("skip-question");
      return here()?.number;
    },
    async enlarge() {
      if (large || !here()) return false;
      const { docs } = page;
      for (const src of ["old.png", "new.png"])
        docs.images.set(`${KEY}|${src}`, {
          hash: docs.doc().hash,
          path: `docs-images/${src}`,
          size: { width: 2000, height: 1000 },
        });
      under = here().number;
      question = page.docs.tour.left[0];
      docs.enlarge(docs.doc());
      large = await overlay(page);
      large.docs.answers.copyOf = async (src) => ({ path: `docs-images/${src}` });
      large.docs.imageOf = (block, doc) => {
        const id = `${KEY}|${block.src}`,
          known = large.docs.images.get(id);
        if (known?.hash !== doc.hash) large.docs.images.set(id, { ...known, hash: doc.hash, reading: true });
        return large.docs.images.get(id);
      };
      return under;
    },
    async save() {
      if (!large) return false;
      files["plan.md"] = files["plan.md"].replace("## Look", `## Look\n\nSaved ${++saves}.`);
      await large.docs.load(cx);
      large.docs.aloneTick(cx);
      await page.docs.load(cx);
    },
    read() {
      if (!large || ![...large.docs.images.values()].some((one) => one.reading)) return false;
      for (const image of large.docs.images.values()) image.reading = false;
      large.docs.readImage(large.docs.zoomed, cx);
    },
    pin(sendNow = false) {
      if (!large) return false;
      const { docs, at } = large,
        side = it.some([0, 1]),
        src = side ? "new.png" : "old.png",
        text = `pin${++word}`;
      if (!docs.marking.on) at("zoomed-comment").handlers.on_click({}, cx);
      const stage = at("zoomed"),
        { left, wide } = docs.zoomed.split();
      const e = {
        click_count: 1,
        local_position: { x: left + wide * (side ? 0.75 : 0.25), y: docs.zoomed.middle().y },
      };
      stage.handlers["on_mouse_down left"](e, cx);
      stage.handlers["on_mouse_up left"](e, cx);
      const spot = docs.comments.box?.on.spot;
      if (spot?.src !== src || spot.file !== src) {
        problems.push(`${text} pressed on ${src}, landed on ${spot?.src} (${spot?.file})`);
        return;
      }
      // Only the first letter needs a draw. The press can come before another one.
      if (sendNow) {
        docs.comments.input.set_value(text[0]);
        docs.comments.input.listeners.change({}, cx);
      }
      const button = sendNow && at("zoomed-send");
      docs.comments.input.set_value(text);
      docs.comments.input.listeners.change({}, cx);
      pins.set(text, src);
      if (sendNow) return act.send(button);
      at("comment-add").handlers.on_click({}, cx);
      return `${text} on ${src}`;
    },
    sendWhileTyping: () => act.pin(true),
    async send(button) {
      if (!large || !pins.size) return false;
      const send = button ?? large.at("zoomed-send"),
        pick = picks.get(under),
        expected = `${button ? "Add this and send" : "Send"} ${pins.size} comment${pins.size === 1 ? "" : "s"}${pick ? " and 1 answer" : ""} to ${name === "hq" ? "HQ" : "Nav flicker"}`;
      if (send.tip !== expected) problems.push(`button: ${send.tip}, wanted ${expected}`);
      const tasks = [];
      send.handlers.on_click({}, { ...cx, spawn: (fn) => tasks.push(fn(cx)) });
      await Promise.all(tasks);
      await settle(20);
      const [, to, words = ""] = sent.filter(([kind]) => kind === "send")[messages++] ?? [];
      if (to !== address) problems.push(`went to ${to}, wanted ${address}`);
      const got = words.match(/\b2[01][ab]\b/g) ?? [];
      if (got.join() !== (pick ? `${under}${pick}` : "")) problems.push(`sent answers: ${got.join()}`);
      const received = words.split(/^Comment \d+ /m).slice(1);
      if (received.length !== pins.size) problems.push(`sent ${received.length} comments, expected ${pins.size}`);
      for (const [text, src] of pins)
        if (!received.some((part) => part.includes(`/${src}`) && part.split(/\s+/).includes(text)))
          problems.push(`missing ${text} on ${src}: ${words}`);
      pins.clear();
      picks.delete(under);
      sidebar();
      page.docs.cameAt = 0;
      page.docs.passGone(cx);
      return send.tip;
    },
    escape() {
      if (!large) return false;
      large.docs.key({ key: "escape", keystroke: "escape" }, cx);
      if (host.state.closed === host.state.props.overlay) {
        large = null;
        host.state.props = {};
        page.docs.cameAt = 0;
        page.docs.passGone(cx);
      }
    },
    async reload() {
      if (large) {
        large.docs.close();
        large = null;
        host.state.props = {};
      }
      page.docs.close();
      page = await first.page();
      start();
    },
  };
  return {
    does: act,
    often: { pick: comments ? 1 : 4, skip: 2, enlarge: 4, pin: 3, send: 4, save: comments ? 3 : 1, escape: 2 },
    kept,
    wrong() {
      it.now += 1000;
      if (large && page.docs.tour?.left[0] !== question) problems.push(`walk moved under the pair on ${under}`);
      if (sent.filter(([kind]) => kind === "send").length !== messages) problems.push("unexpected send");
      const { list, drafts } = kept();
      for (const [text, src] of pins)
        if (![...list, ...drafts].some((c) => !c.sent && c.text === text && c.on.spot?.src === src))
          problems.push(`lost ${text} on ${src}`);
      return problems;
    },
    ends: async () => {
      if (large) large.docs.close();
      host.state.props = {};
      large = null;
      return [];
    },
  };
}
