// The comments you write on docs, for a test: two panes of Docs on the same two docs, the Docs part in the sidebar that finishes what a page was sending, the Inbox's
// way of sending comments, and an HQ that gets them late, not at all, or never says, and that answers some of them under the comment itself. comments-any-order.test.mjs does things to them at random.
import { STOPPED, Words, heldIn, random } from "./any-order.mjs";
import { div } from "./fake-modules/gpui-kit.mjs";
import { InputState } from "./fake-modules/gpui-base.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";

const MIN = 60_000,
  GRACE = 6000,
  DIR = "/fake/home/.claude/plans",
  PLAN = "~/.claude/plans/plan.md",
  OTHER = "~/.claude/plans/other.md",
  BODY =
    "# Plan\n\nVerdict: good, nothing for you.\n\n## One\n\nFirst part.\n\nSecond part.\n\n![Pic](one.png)\n\nLast part.\n";
const claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };

// Which words of a comment are gone once it says something else. One it still says can be lost later, so that one stays in the books.
export const replacedIn = (was, now) => {
  const stays = new Set(Words.in(now));
  return [...Words.in(was)].filter((word) => !stays.has(word));
};

// Many Sends of comments that are written at once and never edited, with pages that close partway and waits as long as it takes to notice.
export const sendsOnly = (it) => begins(it, { isSends: true });
// `stops` is how often Herdr stops a panel right before or after it saves something, and `calm` is what it is there (your-words.mjs).
export async function begins(it, { isSends = false, calm = false, stops = Number(process.env.STOPS ?? 0) } = {}) {
  const { allComments, listOn } = await loadMod("../shared/doc-comments.js");
  const files = new Map([
      [`${DIR}/plan.md`, { text: BODY, at: it.now - MIN }],
      [`${DIR}/other.md`, { text: BODY.replace("# Plan", "# Other"), at: it.now - MIN }],
    ]),
    words = new Words(), // Only its counting. What's wrong here goes by the comments, since one you add to goes again as a whole.
    dropped = new Map(), // The words you erased, cancelled, or removed and left without an Undo, and how.
    got = [], // The messages that arrived: { text, at }.
    missing = new Map(), // Since when a word is nowhere,
    unsaid = new Map(), // and since when a page doesn't say that one may have arrived.
    wrong = [];
  let movedAt = -Infinity, // When the doc last went to another folder,
    savedAt = -Infinity, // and when it was last rewritten.
    saves = 0;
  const hq = {
    address: "t14",
    name: "hq",
    state: "live",
    status: "idle",
    program: claude,
    labels: { "tc.agent": "hq" },
    report: { app: "claude-code" },
    cwd: "/work",
    created_ms: 1,
    turn: 1,
  };
  // Each comment of a message, as the words of yours in it. One on a thread quotes how that began, which is no word that goes.
  const partsOf = (text) =>
      text
        .split(/\n\nAnswer here as always\./)[0]
        .split(/\n\n(?=Comment \d)/)
        .slice(1)
        .map((one) => one.replace(/going on from my comment "[^"]*"(?:, which got the reply "[^"]*")?, /, "")),
    commentsIn = (text) =>
      partsOf(text)
        .map((one) => Words.in(one).join(" "))
        .filter(Boolean);
  // What HQ answered, by its words: { id, at }, as its command came in. It's a panel's command, so one that comes while Docs is loaded again
  // waits for it, as Herdr has it wait.
  const replies = new Map(),
    unshown = new Map(), // Since when a page that has its comment up doesn't show one.
    tellsRow = (command) => {
      if (side.isGone || !host.commandAll(command, it.copy)) it.after(100, () => tellsRow(command));
      else replies.get(/ (r\d+) /.exec(command)[1]).at = it.now;
    };
  const answersTo = (text) => {
    if (!/tc-docs\.reply=<id>/.test(text)) return;
    for (const one of partsOf(text)) {
      const [, id] = /^Comment \d+ \(([^)\s]+)\)/.exec(one) ?? [];
      if (!id) wrong.push(`nothing says how to reply to "${Words.in(one).join(" ")}"`);
      else if (it.chance(0.7))
        it.after(it.some([200, 1500, 8000, 40_000]), () => {
          const words = `r${replies.size + 1}`;
          replies.set(words, { id, at: Infinity }); // Until the sidebar is there to hear it.
          tellsRow(`tc-docs.reply=${id}@t14 ${words} is done.`);
        });
    }
  };
  // A send that was cut off, and that no page could finish, can have arrived. Docs says so, keeps the comment, and your next Send takes it along.
  const mayHaveGone = (one) =>
    Object.values(host.state.shared["tc.docs.answers"] ?? {}).some(({ lost }) =>
      Object.entries(lost ?? {}).some(([way, { maybe }]) => maybe && Words.in(way).join(" ") === one),
    );
  // Those you were told that of by your last press on a Send. One you weren't told of yet stays until the next.
  const knew = new Set();
  const pressing = () => {
    refused.clear();
    for (const { lost } of Object.values(host.state.shared["tc.docs.answers"] ?? {}))
      for (const [way, { maybe }] of Object.entries(lost ?? {})) if (maybe) knew.add(Words.in(way).join(" "));
  };
  const arrives = (text) => {
    const before = new Set(got.flatMap((one) => commentsIn(one.text)));
    for (const one of commentsIn(text)) {
      if (before.has(one) && !mayHaveGone(one)) wrong.push(`the comment "${one}" went twice`);
    }
    got.push({ text, at: it.now });
  };
  // A message arrives, is refused, or waits for as long as anyone lets it. A page that goes meanwhile doesn't stop it.
  const sends = (text, { timeout = 40_000 } = {}) => {
    for (const one of commentsIn(text)) {
      // A send already handed to hc can arrive after the edit. No new one can take those words.
      for (const word of one.split(" "))
        if (dropped.get(word) === "erased") wrong.push(`${word} went after you erased it`);
      if (refused.has(one)) wrong.push(`"${one}" went again with no press`);
      if (mayHaveGone(one) && !knew.has(one))
        wrong.push(`"${one}" may have arrived, and went again with no press since`);
    }
    const how = calm ? 300 : it.some([300, ...(isSends ? ["refused"] : [300, 300]), 2500, 12_000, "never", "refused"]);
    if (how === "never")
      return it.answers(timeout, () => {
        throw new Error("it took too long");
      });
    if (how === "refused") {
      // A page that closed can have got as far as its next send, and hears of neither.
      const before = isFromGone(commentsIn(text)) ? -1 : gone;
      return it.answers(200, () => {
        if (gone === before) for (const one of commentsIn(text)) refused.add(one);
        return { code: 1, stdout: "", stderr: "no" };
      });
    }
    it.after(how, () => {
      hq.turn++;
      arrives(text);
      answersTo(text);
    });
    return it.answers(how + 100, () => ({ code: 0, stdout: "", stderr: "" }));
  };
  const isFromGone = (ones) =>
    Object.values(host.state.shared["tc.docs.answers"] ?? {}).some(({ sendId, goes }) => {
      const [, pane] = /^page-.*@(.+)$/.exec(sendId ?? "") ?? [];
      return (
        pane &&
        !pages.some((page) => page.pane === pane) &&
        Object.keys(goes ?? {}).some((way) => ones.includes(Words.in(way).join(" ")))
      );
    });
  // One that was refused is back with you, so nothing sends it again before you press.
  const refused = new Set();
  let draftTill = 0;
  let gone = 0; // How many pages have closed. One that did never heard it, so what it sent is finished by another.
  const watching = new Set();
  // One page can hear of a save, or read the docs, well after another.
  const changed = () => {
    for (const ends of [...watching]) it.after(it.some([1, 1, 400, 3000]), ends);
    watching.clear();
  };
  host.reset({
    appHome: tempFolder("your-comments-"),
    window: { platform: "macos", visible: true, active: true },
    focused: { tab: "t1", pane: "p1" },
    panes: [
      { pane: "p1", tab: "t1", mod: "tc-docs" },
      { pane: "p2", tab: "t1", mod: "tc-docs" },
    ],
    spaces: [{ id: "s1", name: "app", active: true, folder: "/code", tabs: [{ id: "t1", name: "1" }] }],
    props: null,
    terminals: [hq],
    shared: {
      "tc.docs.answers": Object.fromEntries(
        [PLAN, OTHER].map((key) => [key, { from: { address: "t14", name: "hq" }, said: {} }]),
      ),
    },
    exec: (command, args) =>
      command === "sh"
        ? it.answers(calm ? 20 : it.some([20, 20, 20, 300, 1500]), () => ({
            code: 0,
            stdout: [...files].map(([path, { text, at }]) => `${at} ${text.length} ${path}`).join("\n"),
            stderr: "",
          }))
        : it.answers(100, () => ({ code: 1, stdout: "", stderr: "not in this test" })), // A close-up of a picture, which a comment goes without.
    readTextFile: async (path) => files.get(path)?.text ?? null,
    hc: (args, opts) => (args[0] === "send" ? sends(args[2], opts) : Promise.resolve({ code: 0, stdout: "" })),
    boxes: () => (!calm && it.now < draftTill ? "draft" : calm || it.chance(0.9) ? "empty" : "draft"),
    arrived: (_to, since, text) =>
      !calm && it.chance(0.1)
        ? "unknown"
        : got.some((one) => one.at >= Number(since) && one.text.trim() === text.trim())
          ? "yes"
          : "no",
    watchFolder: () => {
      const { promise, resolve } = Promise.withResolvers();
      watching.add(resolve);
      promise.cancel = () => {};
      return promise;
    },
  });
  it.isBrisk = true;
  await it.starts({ restart: true });

  const on = { p1: PLAN, p2: PLAN }; // What each pane was on, for a page that starts again there.
  const pages = [];
  const starts = async (pane) => {
    const page = await it.add(
      async (cx, load) => {
        const { default: Docs } = await load("mods/tc-docs/main.js"),
          view = new Docs();
        view.init(null, cx);
        view.pieces.ahead = Infinity;
        Object.assign(view, { width: 1400, height: 1000 });
        view.imageOf = ({ src }) => ({ path: `docs-images/${src}`, size: { width: 2000, height: 1000 } });
        // The strip over it says which pane it's in, sooner for one than for the other.
        cx.timer.after(it.some([1, 30, 400, 2500]), (cx) => {
          view.foundPane(pane, cx);
          goesOn(view, cx);
        });
        const goesOn = (view, cx) => {
          if (!view.docs) return cx.timer.after(50, (cx) => goesOn(view, cx));
          if (!view.wasTyping && !view.doc()) view.show(now(on[pane]), cx);
        };
        return view;
      },
      { closes: (view, cx) => it.chance(0.7) && view.close(undefined, cx) },
    );
    return Object.assign(page, { pane });
  };
  for (const pane of ["p1", "p2"]) pages.push(await starts(pane));
  // The sidebar, as far as comments go: its row for Docs, and what its Inbox sends.
  const sideStarts = () =>
    it.add(
      async (cx, load) => {
        const { default: Docs } = await load("mods/tc-docs/main.js"),
          { Answering } = await load("mods/tc-side/answering.js"),
          row = new Docs(),
          answering = new Answering(() => []);
        host.state.props = { part: "sidebar" };
        row.init({ part: "sidebar" }, cx);
        host.state.props = null;
        cx.timer.every(1000, (cx) => {
          answering.renew();
          answering.resume(cx);
        });
        return { row, answering };
      },
      { render: () => div() },
    );
  let side = await sideStarts();
  // The Inbox's Send for a doc's comments, which says so at once and begins two frames later (`letGo` in inbox.js).
  const sendsAlone = (some) => {
    const { answering } = side.view;
    answering.hold([], [some]);
    side.cx.timer.after(32, (cx) => cx.spawn((cx) => answering.sendComments(some, cx)));
  };

  if (stops) {
    const roll = random(1 + Math.floor(it.roll() * 1e6)); // Of its own, so the rest goes as it would without.
    host.refuseShared = host.afterShared = (key) => {
      if (!calm && it.isTimer && /^tc\.docs\.(comments|answers|threads|moved)$/.test(key) && roll() < stops / 2)
        throw new Error(STOPPED);
    };
  }

  const moved = () => host.state.shared["tc.docs.moved"] ?? {};
  const now = (key) => {
    while (moved()[key]) key = moved()[key];
    return key;
  };
  const record = () => {
    const all = allComments();
    return [PLAN, OTHER].map(now).map((key) => all[key] ?? {});
  };
  const comments = ({ view }) => view.comments,
    standIn = () => globalThis[Symbol.for("tc.typing")]?.["tc-docs"]?.left?.had;
  // Every place a word can still come from.
  const kept = () => ({
    list: record().flatMap(({ list = [] }) => list),
    // A copy in the edit history isn't proof the words came back.
    drafts: record().flatMap(({ drafts = [] }) => drafts.map(({ id, text }) => ({ id, text }))),
    boxes: pages.map((page) => comments(page).box?.text),
    removed: pages.flatMap((page) => comments(page).removed),
    standIn: standIn(),
    going: pages.map(({ view: { wasTyping: back } }) => back && (!back.left.over || back.to?.input) && back.left.had), // Not once its words were taken out.
  });
  const drops = (text, how) => {
    for (const word of Words.in(text)) if (!dropped.has(word)) dropped.set(word, how);
  };
  const restored = (text) => {
    for (const word of Words.in(text)) dropped.delete(word);
  };
  // Saved comments whose box you emptied, { id: what it said }. Other words typed there take the place of those once they're saved.
  const emptied = new Map(),
    replaces = () => {
      for (const [id, was] of emptied) {
        const now = kept().list.find((c) => c.id === id);
        if (!now || now.text === was) continue;
        drops(replacedIn(was, now.text).join(" "), "replaced");
        emptied.delete(id);
      }
    };
  // An Undo is there until its page goes on or is loaded again.
  const undoEnds = (page) => {
    for (const { comment, record } of comments(page).removed) {
      drops(comment.text, "removed");
      if (record) for (const { item } of [...record.list, ...record.drafts]) drops(item.text, "removed");
    }
  };
  // Each reply is kept once under its comment, and a page that shows the comment shows it, once it had a moment to.
  const lostReplies = () => {
    const threads = host.state.shared["tc.docs.threads"] ?? {},
      all = kept().list,
      out = [];
    for (const [words, { id, at }] of replies) {
      if (it.now - at < GRACE) continue;
      const times = (threads[id]?.replies ?? []).filter(({ text }) => text === `${words} is done.`).length;
      if (times > 1 || (!times && all.some((c) => c.id === id))) out.push(`the reply ${words} is kept ${times} times`);
      for (const page of pages) {
        const doc = page.view.doc(),
          list = doc ? listOn(doc) : [];
        if (!times || !list.some((c) => c.id === id)) continue;
        const { now: drawn } = page.view.comments,
          shows = [...drawn.values()].flat().some(({ more }) => more.some((one) => one.text === `${words} is done.`));
        const which = `${page.pane} ${words}`;
        if (shows) unshown.delete(which);
        else if (it.now - (unshown.get(which) ?? unshown.set(which, it.now).get(which)) > GRACE)
          out.push(`${page.pane} doesn't show the reply ${words}`);
      }
    }
    return out;
  };
  const front = (page) => {
    host.state.focused = { tab: "t1", pane: page.pane };
  };
  let typedIn = null;
  const types = async () => {
    // A hand takes longer to get to the other pane than that pane takes to show what was typed here.
    if (typedIn && it.keyboard && it.keyboard.panel !== typedIn) await it.pass(300);
    const { box, panel } = it.keyboard ?? {},
      its = panel?.view.comments;
    typedIn = panel;
    if (!box) return false;
    const id = its?.box?.id ?? lastBox.get(panel);
    lastBox.set(panel, id);
    const word = words.next();
    words.typed(word, "a comment");
    // The box went with its copy, or a press just before it closed the box, so the key is for nobody.
    const got = await it.type(word);
    if (!heldIn(kept(), word).length) {
      // One cancelled in the other page doesn't come back with a key that was on its way to it here.
      if (got && !closed && !(cancelled.has(id) && !its?.box)) wrong.push(`${word} went nowhere`);
      dropped.set(word, "typed at a box that was closed");
    }
    return word;
  };
  let closed = false;
  const cancelled = new Set(),
    lastBox = new Map(); // The comment each page's box was for as you typed there last.
  const looks = async () => {
    await it.pass(it.some([20, 20, 40, 700]));
    closed = false;
  };
  const presses = async (part, before = () => {}) => {
    if (!part) return false;
    front(part.panel);
    pressing();
    before(part.panel);
    const beforePress = ["comment-add", "answers-send"].includes(part.id) ? kept() : null;
    if (!(await it.press(part))) return false;
    // Only a replacement accepted by this press retires the original.
    for (const { id, text } of beforePress?.drafts ?? []) {
      const original = beforePress.list.find((c) => c.id === id);
      if (original && text.trim() && kept().list.some((c) => c.id === id && c.text === text.trim())) {
        drops(original.text, "replaced");
        restored(text);
      }
    }
    closed = true;
    let said = `${part.panel.pane} ${part.id}`;
    if (!isSends && it.chance(0.4)) {
      const typed = await types();
      if (typed) said += `, then ${typed}`;
    }
    await looks();
    return said;
  };
  const pressable = (like) => it.all(({ id, on }) => on.on_click && like.test(id ?? ""));
  const reading = () => pages.filter((page) => page.view.doc());
  const opens = async (page = it.some(reading())) => {
    if (!page) return null;
    const { view } = page,
      doc = view.doc(),
      say = it.some(["First", "Second", "Last"]);
    if (it.chance(0.15)) return (await presses(it.at("comment-whole", page))) ? page : null;
    if (it.chance(0.15)) {
      // The marker on a picture. What's drawn is its own test's (image-view), so this goes in where a stroke ends.
      const spot = {
        shape: "ink",
        ink: [
          [
            [1, 2],
            [3, 4],
          ],
        ],
        area: [1, 2, 3, 4],
        of: [2000, 1000],
        src: "one.png",
        file: "one.png",
      };
      front(page);
      view.comments.pin(
        doc,
        doc.blocks.findIndex(({ kind }) => kind === "image"),
        spot,
      );
      page.cx.notify();
      await looks();
      return page;
    }
    const index = doc.blocks.findIndex(({ text }) => text?.includes(say)),
      part = it.at(`part-${doc.key}|${index}`, page);
    if (!part) return null;
    part.on.on_hover(true, part.cx);
    await it.pass(20);
    return (await presses(it.at(`comment-${index}`, page))) ? page : null;
  };
  const written = (view) => view.comments.box?.on.kind === "doc" || view.comments.box;
  const goes = async (page, key) => {
    undoEnds(page);
    on[page.pane] = key;
    page.view.show(now(key), page.cx);
    page.cx.notify();
  };

  const does = {
    opens: async () => {
      const page = await opens();
      return page ? `in ${page.pane}` : false;
    },
    writes: async () => {
      const page = it.some(reading());
      if (!page) return false;
      if (!written(page.view) || it.chance(0.2)) if (!(await opens(page))) return false;
      if (!comments(page).box) return false;
      front(page);
      await it.press(it.at("comment-box", page));
      await it.pass(20);
      const typed = await types();
      await it.pass(it.some([0, 0, 30, 700]));
      return typed && `${typed} in ${page.pane}`;
    },
    // A quick mark, on the whole doc or on words you selected, mostly with its reason right after.
    marks: async () => {
      const page = it.some(reading());
      if (!page) return false;
      const { view } = page,
        doc = view.doc();
      if (it.chance(0.5)) {
        view.pane ??= { x: 0, y: 0 };
        const piece = doc.blocks.findIndex(({ text }) => text?.includes("Second")) + 1;
        view.selects(doc, piece)({ text: "Second", position: { x: 200, y: 300 } }, page.cx);
        page.cx.notify();
        await it.pass(20);
      }
      const all = pressable(/^(?:whole|end|quote)-(?:love|not|why)$/).filter(({ panel }) => panel === page);
      return presses(it.some([...all.filter(({ id }) => id.startsWith("quote-")), ...all]));
    },
    types: async () => {
      const typed = await types();
      await it.pass(it.some([0, 30, 700]));
      return typed;
    },
    erases: async () => {
      const page = pages.find((page) => it.keyboard?.box === comments(page).input && comments(page).box),
        { box } = page ? comments(page) : {};
      if (!box?.text.trim()) return false;
      const original = kept().list.find((c) => c.id === box.id),
        had = box.text,
        newer = kept().drafts.find((c) => c.id === box.id && c.text !== had);
      if (newer) return false; // A stale box can't erase what another page typed since.
      drops(box.text, "erased");
      if (original) restored(original.text);
      if (original) emptied.set(box.id, original.text);
      const input = comments(page).input;
      input.set_value("");
      it.tells(input, "change", page);
      if (original && !kept().list.some((c) => c.id === box.id && c.text === original.text))
        wrong.push(`emptying the box lost ${original.text}`);
      await it.pass(it.some([0, 30, 700]));
    },
    // Reopening and clearing a saved comment is rare if the presses have to come together by chance.
    clears: async () => {
      const edits = pressable(/^edit-/).filter((part) =>
        kept().list.some((c) => !c.sent && part.id === `edit-${c.id}`),
      );
      const part = it.some(edits);
      if (!part || !(await presses(part))) return false;
      const { box } = comments(part.panel);
      if (!box || part.id !== `edit-${box.id}`) return false;
      await does.erases();
      if (it.chance(0.5)) await types();
      if (it.chance(0.5)) await does.cancels();
      return `${part.panel.pane} ${part.id}`;
    },
    adds: () => presses(it.some(pressable(/^comment-add$/))),
    cancels: async () => {
      const part = it.some(pressable(/^comment-cancel$/)),
        { id, text } = (part && comments(part.panel).box) ?? {},
        original = id && kept().list.find((c) => c.id === id),
        newer = kept().drafts.find((c) => c.id === id && c.text !== text),
        said = await presses(part, () => id && cancelled.add(id));
      if (said && original) {
        drops(text, "cancelled");
        if (!newer) emptied.delete(id); // It says what it did before, and what's typed there later is another edit.
        const saved = kept().list.find((c) => c.id === id),
          undo = kept().removed.some(({ comment }) => comment.id === id && comment.text === original.text),
          stillEditing = newer && kept().drafts.some((c) => c.id === id && c.text === newer.text);
        if (saved?.text !== original.text && !undo && !stillEditing) wrong.push(`Cancel lost ${original.text}`);
        if (saved) restored(saved.text);
      }
      return said;
    },
    edits: () => presses(it.some(pressable(/^edit-/))),
    removes: async () => {
      const part = it.some(pressable(/^remove-/));
      if (!part) return false;
      const id = part.id.slice("remove-".length),
        original = kept().list.find((c) => c.id === id),
        draft = kept().drafts.find((c) => c.id === id),
        wasDrawnBefore = part.cx.isOver(),
        said = await presses(part);
      if (said && (original || draft)) {
        // A press right on an update can be on what the copy before drew. Only that one does nothing, so the comment is still there.
        const back = [
          comments(part.panel).removed.findLast((r) => r.comment.id === id),
          ...(wasDrawnBefore ? [...kept().list, ...kept().drafts].filter((c) => c.id === id) : []),
        ];
        for (const version of [original, draft])
          if (version?.text.trim()) {
            if (!Words.in(version.text).every((word) => heldIn(back, word).length))
              wrong.push(`Remove lost ${version.text}`);
            restored(version.text);
          }
      }
      return said;
    },
    undoes: async () => {
      const part = it.some(pressable(/^undo-/)),
        said = await presses(part);
      if (said) {
        const id = part.id.slice("undo-".length);
        cancelled.delete(id);
        restored(kept().list.find((c) => c.id === id)?.text);
        restored(kept().drafts.find((c) => c.id === id)?.text);
      }
      return said;
    },
    // On a thread, with a word at once, as you'd type it.
    replies: async () => {
      const said = await presses(it.some(pressable(/^answer-back-/)));
      if (!said) return false;
      const page = it.some(reading().filter(({ view }) => view.comments.box?.on.re));
      if (!page) return said;
      front(page);
      await it.press(it.at("comment-box", page));
      await it.pass(20);
      const typed = await types();
      await it.pass(it.some([0, 30, 700]));
      return `${said}, and ${typed}`;
    },
    escapes: async () => {
      if (!(await it.key("escape"))) return false;
      await looks();
    },
    leaves: async () => {
      if (!it.keyboard) return false;
      InputState.focused = null;
      it.isDirty = true;
      await looks();
    },
    sends: () => presses(it.some(pressable(/^answers-send$/))),
    inbox: async () => {
      const { answering } = side.view,
        some = it.some(answering.commented().filter(({ list, to }) => list.length && to));
      if (!some) return false;
      pressing();
      sendsAlone(some);
      await it.pass(it.some([0, 40, 700]));
      return some.key;
    },
    goes: async () => {
      const page = it.some(pages);
      if (!page.view.docs) return false;
      front(page);
      await goes(page, it.some([PLAN, PLAN, OTHER]));
      await looks();
      return `${page.pane} to ${on[page.pane]}`;
    },
    waits: async () => {
      const ms = it.some([100, 1000, 3000, 30_000]);
      await it.pass(ms);
      return `${ms} ms`;
    },
    // Docs is loaded again, now and then twice, and what's done next can come before either page has its docs, its pane or its box.
    updates: async () => {
      pages.forEach(undoEnds);
      const isNew = it.chance(0.7);
      await it.starts({ isNew });
      if (it.chance(0.2)) {
        await it.pass(it.some([0, 20, 300]));
        await it.starts({ isNew: false });
      }
      await it.pass(it.some([0, 20, 60, 400, 3000]));
      return isNew ? "to other code" : "with the same code";
    },
    restarts: async () => {
      await it.pass(2500);
      pages.forEach(undoEnds);
      await it.starts({ restart: true });
      await it.pass(it.some([20, 400, 3000]));
    },
    // Never right after a move, nor the other way around: one that's both before Docs has looked is a new doc to it, and what was said of the
    // old one stays there.
    saves: async () => {
      if (it.now - movedAt < 10_000) return false;
      const path = files.has(`${DIR}/plan.md`) ? `${DIR}/plan.md` : `${DIR}/sub/plan.md`,
        { text } = files.get(path);
      files.set(path, {
        text: text.includes("Zero") ? BODY : BODY.replace("First part.", "Zero part.\n\nFirst part."),
        at: it.now + ++saves,
      });
      savedAt = it.now;
      changed();
      await it.pass(it.some([0, 200, 1000, 5000]));
    },
    moves: async () => {
      if (it.now - savedAt < 10_000) return false;
      const [from, to] = files.has(`${DIR}/plan.md`) ? ["plan.md", "sub/plan.md"] : ["sub/plan.md", "plan.md"];
      files.set(`${DIR}/${to}`, files.get(`${DIR}/${from}`));
      files.delete(`${DIR}/${from}`);
      movedAt = it.now;
      changed();
      await it.pass(it.some([0, 200, 1000, 5000]));
      return `to ${to}`;
    },
  };
  const some = {
    says: async () => {
      const page = it.some(reading());
      if (!page || !(await opens(page)) || !comments(page).box) return false;
      front(page);
      await it.press(it.at("comment-box", page));
      await it.pass(20);
      const typed = it.keyboard?.panel === page && (await types());
      if (!typed) return false;
      await it.pass(20);
      await it.press(it.at("comment-add", page));
      await it.pass(it.some([20, 700]));
      return `${typed} in ${page.pane}`;
    },
    replies: async () => {
      const said = await does.replies(),
        page = said && it.some(reading().filter(({ view }) => view.comments.box?.on.re));
      if (page) await it.press(it.at("comment-add", page));
      await it.pass(it.some([20, 700]));
      return said;
    },
    sends: async () => {
      const send = it.some(pressable(/^answers-send$/));
      if (!send) return false;
      front(send.panel);
      pressing();
      await it.press(send);
      await it.pass(it.some([20, 200, 1000]));
      return send.panel.pane;
    },
    // Its tab closes, and the doc is opened in another.
    closes: async () => {
      const at = it.some([0, 1]),
        old = pages[at],
        pane = `p${++opened}`;
      undoEnds(old);
      gone++;
      if (it.chance(0.5)) old.view.close(undefined, old.cx);
      it.closes(old);
      on[pane] = on[old.pane];
      host.state.panes = host.state.panes.map((one) => (one.pane === old.pane ? { ...one, pane } : one));
      pages[at] = await starts(pane);
      await it.pass(it.some([20, 700, 3000]));
      return `${old.pane}, and ${pane} opens`;
    },
    waits: async () => {
      const ms = it.some([500, 2000, 9000, 40_000, 58_000, 61_000]) + Math.floor(it.roll() * 3000);
      await it.pass(ms);
      return `${ms} ms`;
    },
    inbox: does.inbox,
    updates: does.updates,
    // What's written on a doc in the very second it moves isn't about sending, but a Send can be pressed then, on a page that hasn't seen it.
    moves: async () => {
      const to = await does.moves(),
        by = [];
      if (!to) return false;
      for (let times = 0; times < 3; times++) {
        const pane = it.chance(0.5) && (await some.sends());
        if (pane) by.push(pane);
        await it.pass(it.some([20, 300]));
      }
      await it.pass(5000);
      return `${to}${by.length ? `, with a Send in ${by.join(" and ")}` : ""}`;
    },
    // One Send behind another, and what they went from is gone. By themselves the steps above seldom come in this order.
    cutsOff: async () => {
      const did = [];
      for (let times = 0; times < 2; times++) did.push(await some.says(), await some.sends());
      if (it.chance(0.3)) did.push(await some.moves());
      did.push(it.chance(0.7) ? await some.closes() : await some.updates());
      await it.pass(50_000 + Math.floor(it.roll() * 40_000));
      return did.filter(Boolean).join(", ");
    },
    // The sidebar goes while it may be sending, and comes back at once or much later. It finishes what it was sending then.
    sideGoes: async () => {
      it.closes(side);
      gone++;
      const ms = it.some([20, 1000, 70_000, 130_000]);
      await it.pass(ms);
      side = await sideStarts();
      await it.pass(it.some([20, 3000, 70_000]));
      return `for ${ms} ms`;
    },
    // Nothing is taken while something is being typed in its terminal, so a send is on its way for as long.
    drafts: async () => {
      if (it.now < draftTill) return false;
      const ms = it.some([20_000, 70_000, 170_000]);
      draftTill = it.now + ms;
      return `for ${ms / 1000} s`;
    },
  };
  let opened = pages.length;
  return {
    does: isSends ? some : does,
    kept,
    by: {
      pages,
      got,
      dropped,
      closesSide: () => it.closes(side),
      opensSide: async () => (side = await sideStarts()),
      // As the Inbox's Send does with the comments of the doc that's there now.
      sendsFromInbox: () => {
        const [some] = side.view.answering.commented().filter(({ list, to }) => list.length && to);
        sendsAlone(some);
      },
    },
    often: {
      writes: 9,
      types: 5,
      adds: 4,
      edits: 4,
      clears: 3,
      removes: 2,
      undoes: 4,
      replies: 5,
      sends: 4,
      inbox: 3,
      waits: 3,
      updates: 2,
      goes: 2,
      ...(isSends && {
        says: 8,
        sends: 8,
        closes: 4,
        waits: 5,
        drafts: 2,
        moves: 2,
        inbox: 4,
        sideGoes: 3,
        cutsOff: 6,
        updates: 1,
      }),
    },
    wrong: () => {
      const all = kept(),
        out = [...wrong];
      replaces();
      // While Docs is loaded again a word can be only in the copy before for a moment.
      for (const word of words.all.keys())
        if (dropped.has(word) || heldIn(all, word).length) missing.delete(word);
        else if (it.now - (missing.get(word) ?? missing.set(word, it.now).get(word)) > GRACE)
          out.push(`${word} is lost`);
      // One that arrived and is still here to send says so, on each page that has its doc up.
      const come = new Set(got.flatMap(({ text }) => commentsIn(text)));
      for (const page of pages) {
        const doc = page.view.doc(),
          list = doc ? listOn(doc) : [],
          { goes, next, lost } = (doc && host.state.shared["tc.docs.answers"]?.[doc.key]) ?? {},
          still = list.filter(({ sent, text }) => !sent && come.has(Words.in(text).join(" "))),
          isUp = still.length && !goes && !Object.keys(next ?? {}).length && !page.view.answers.sending(doc),
          name = `${page.pane} ${still.map(({ text }) => text).join(" and ")}`;
        if (!isUp || /may have/.test(page.view.answers.failedOn(doc) ?? "")) unsaid.delete(page);
        else if (it.now - (unsaid.get(page) ?? unsaid.set(page, it.now).get(page)) > GRACE)
          out.push(`${name} arrived, and nothing says it may have${lost ? "" : " (nothing kept)"}`);
      }
      out.push(...lostReplies());
      // In one comment and its draft, never in two.
      const by = new Map();
      for (const { id, text } of [...all.list, ...all.drafts])
        for (const word of Words.in(text)) by.set(word, (by.get(word) ?? new Set()).add(id));
      for (const [word, ids] of by) if (ids.size > 1) out.push(`${word} is in two comments`);
      for (const text of [...all.list, ...all.drafts].map((c) => c.text).concat(all.boxes.filter(Boolean)))
        if (new Set(Words.in(text)).size < Words.in(text).length) out.push(`"${text}" has a word twice`);
      return out;
    },
    // You send all there is from each doc, and then everything you wrote and didn't drop has arrived.
    ends: async () => {
      calm = true;
      await it.pass(2 * MIN);
      const [page] = pages;
      for (const key of [PLAN, OTHER]) {
        await goes(page, key);
        await it.pass(1000);
        for (let times = 0; times < 4; times++) {
          // A doc that's open in the other pane is shown there.
          const send = pages.map((one) => it.at("answers-send", one)).find((one) => one?.on.on_click);
          if (!send) break;
          pressing();
          await it.press(send);
          await it.pass(5000);
        }
        await it.pass(MIN);
      }
      const all = got.flatMap(({ text }) => partsOf(text)).join("\n"),
        undone = pages.flatMap((page) => comments(page).removed),
        out = [...wrong];
      replaces();
      for (const word of words.all.keys())
        if (!dropped.has(word) && !Words.in(all).includes(word) && !heldIn(undone, word).length)
          out.push(`${word} never arrived, and nothing says so`);
      return out;
    },
  };
}
