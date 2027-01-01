import { isDeepStrictEqual } from "node:util";
import { did, historyOf, inbox, toRecover, toSend } from "./comment-actions.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { open } from "./doc-page.mjs";

export const CKEY = "tc.docs.comments";
export const BODY = (n) => `# Doc ${n}\n\nIntro words.\n\n## One\n\nFirst part.\n\nSecond part.\n\nThird part.\n`;
host.reset({ shared: {} });
export const { Comments } = await loadMod("tc-docs/comments.js");
export const dc = await loadMod("../shared/doc-comments.js");
export const { parseDoc } = await loadMod("tc-docs/docs.js");
export const store = await loadMod("tc-docs/comment-store.js");
export const { followMoves } = await loadMod("tc-docs/store.js");
export const { ANSWERS, MOVED, keyNow, say } = await loadMod("../shared/doc-answers.js");
export const { keyOf } = await loadMod("../shared/doc-paths.js");
export const cx = { notify() {}, timer: { after() {}, every() {} }, stop_propagation() {} };
export const mkDoc = (key, n, v = 0) => {
  const d = parseDoc("x.md", BODY(n) + (v ? `\nAdded ${v}.\n` : ""));
  return Object.assign({}, d, { key, blocks: d.blocks, verdict: d.verdict, tldr: d.tldr, hash: n + "-" + v });
};
// A sidebar in the outgoing engine can see the move first. All it has to
// copy to the new path is the last successful write, including after a stop.
export function sidebarMove(from, to) {
  const shared = host.state.shared;
  const { [to]: _old, ...past } = shared[MOVED] ?? {};
  // As `followMoves` keeps it: each says where its doc is by now.
  shared[MOVED] = {
    ...Object.fromEntries(Object.entries(past).map(([key, at]) => [key, at === from ? to : at])),
    [from]: to,
  };
  const disk = shared[CKEY];
  if (disk) {
    const next = { ...disk };
    if (disk[from]) next[to] = structuredClone(disk[from]);
    else delete next[to];
    shared[CKEY] = next;
  }
}
// A mark with room for a reason starts as a draft, just as in quick-marks.js.
export function mark(page, doc, name, id) {
  page.ownMark = id;
  const { drafts } = dc.commentsOn(doc);
  const on = store.anchorOf(doc, 2);
  dc.keepComments(doc, { drafts: [...drafts, { id, on, text: dc.MARKS[name] }] });
  page.edit(doc, id);
}
// Walk the controls on one comment. The driver can see the editor, the
// rendered rows and what Send actually takes. Only actions go into historyOf.
export const stopped = Symbol("stopped");
export const kinds = ["saved", "new", "sent", "mark", "legacy", "editing"];
export function replay(kind, count, steps, sample, leaf = false) {
  host.reset({ shared: {} });
  globalThis[Symbol.for("tc.boxes")].clear(); // Those of the replay before.
  const original = mkDoc("~/docs/walk.md", "walk");
  let doc = original,
    current = doc,
    retryMove = false;
  const pages = Array.from({ length: count }, () => new Comments()),
    history = historyOf(kind),
    a = pages[0],
    jobs = [];
  for (const p of pages) p.ready(doc);
  const type = (p, text) => {
    p.input.set_value(text);
    p.input.listeners.change({}, cx);
    p.keep();
  };
  let id;
  if (kind === "legacy" || kind === "editing") {
    id = "legacy";
    const saved = { id, on: store.anchorOf(doc, 2), text: "Saved" };
    host.state.shared[CKEY] = {
      [doc.key]:
        kind === "legacy"
          ? { list: [], drafts: [{ ...saved, shut: true }] }
          : { list: [saved], drafts: [{ ...saved, text: "Unfinished" }] },
    };
    pages[0] = new Comments();
    pages[0].ready(doc);
  } else if (kind === "mark") {
    id = dc.markId("not") + "walk";
    mark(a, doc, "not", id);
  } else {
    a.open(doc, 2);
    id = a.box.id;
    if (kind !== "new") {
      type(a, "Saved");
      a.add(doc);
      if (kind === "sent") dc.commentsWent(doc, a.take(doc), { at: 5, to: "t14" });
    }
  }
  const faults = [];
  // Compare the two sides of the operation directly. This observation
  // never supplies a word to the action model.
  let beforeRemove,
    restored = false;
  function checkSend(taken, expected, where) {
    if (expected === null ? taken.length : taken.length !== 1 || taken[0].id !== id || taken[0].text !== expected)
      faults.push(`${where} expected ${JSON.stringify(expected)}, took ${JSON.stringify(taken.map((c) => c.text))}`);
    if (taken.length && kind !== "mark" && store.placeOf(current, taken[0].on).index !== 2)
      faults.push(`${where} lost the comment's paragraph`);
  }
  let writes = 0,
    choices;
  const going = (_doc, c) => (jobs.some((j) => j.comment.text === c.text) ? 10 : 0);
  const receipt = (sent, where = doc) => dc.commentsWent(where, sent, { at: Date.now(), to: "t14" });
  if (sample) sample(available(0));
  for (const [index, step] of steps.entries()) {
    const { action, who, words, stop, nth } = step,
      page = pages[who];
    let sent,
      interrupted = false;
    page.since = going;
    writes = 0;
    const hook = stop === "before" ? "refuseShared" : "afterShared";
    const moving = action === "Docs move" || action === "retry move";
    host[hook] = (key) => {
      if ((moving || key === CKEY) && ++writes === nth) throw stopped;
    };
    try {
      switch (action) {
        case "old cancel":
        case "old remove": {
          delete globalThis.tcComments; // Both engines inherited the starting comment.
          // The outgoing engine acts after this one has read the doc.
          // Saving an unrelated key mustn't restore its old copy.
          const other = new Comments(),
            elsewhere = mkDoc("~/other.md", "other");
          other.ready(elsewhere);
          other.open(elsewhere, 2);
          host.state.copies = true;
          try {
            dc.allComments();
            const disk = structuredClone(host.state.shared[CKEY]);
            if (action === "old cancel") disk[doc.key].drafts = [];
            else delete disk[doc.key];
            host.state.shared[CKEY] = disk;
            type(other, "Elsewhere");
          } finally {
            host.state.copies = false;
          }
          break;
        }
        case "Docs move":
        case "retry move": {
          if (!retryMove) {
            host.state.shared["tc.docs.listed"] = { [original.key]: original.hash };
            host.state.shared[ANSWERS] = { [original.key]: { said: {} } };
          }
          retryMove = true;
          followMoves([{ ...current, key: "~/docs/sub/walk.md" }]);
          retryMove = false;
          break;
        }
        case "sidebar move":
        case "rename": {
          const from = current.key,
            to = action === "rename" ? "~/docs/renamed.md" : "~/docs/sub/walk.md";
          current = { ...current, key: to };
          sidebarMove(from, to);
          break;
        }
        case "change heading":
        case "change paragraph": {
          const [before, after] =
            action === "change heading" ? ["One", "Changed heading"] : ["First part.", "Changed paragraph."];
          current = doc = {
            ...current,
            blocks: current.blocks.map((b) => (b.text === before ? { ...b, text: after } : b)),
          };
          page.ready(doc);
          break;
        }
        case "reopen":
        case "revisit":
          page.leave();
          pages[who] = new Comments();
          break;
        case "other account": {
          // Claude accounts on the same computer share Herdr's home.
          host.state.terminals = [
            {
              address: "t14",
              state: "live",
              program: { key: "claude" },
              labels: { "tc.agent": "hq", "tc.account": "claude2" },
            },
          ];
          const path = current.key.replace("~", "/fake/home");
          doc = { ...current, key: keyOf(path) };
          pages[who] = new Comments();
          pages[who].ready(doc);
          break;
        }
        case "open":
          page.edit(doc, id);
          break;
        case "save":
          page.keep();
          break;
        case "type":
        case "clear":
          type(page, words);
          break;
        case "backspace":
        case "cut and mistype": {
          const before = page.input.value();
          const changes =
            action === "backspace"
              ? Array.from({ length: before.length }, (_, i) => before.slice(0, -1 - i))
              : ["", "x", ""];
          for (const text of changes) {
            page.input.set_value(text);
            // A stopped handler does not stop the next physical key.
            try {
              page.input.listeners.change({}, cx);
            } catch (e) {
              if (e !== stopped) throw e;
              interrupted = true;
            }
          }
          page.keep();
          break;
        }
        case "letters then other cancel":
        case "letters":
          page.input.set_value(page.input.value() + words);
          page.input.listeners.change({}, cx);
          if (action === "letters then other cancel") pages[1 - who].cancel(doc);
          break;
        case "add":
          page.add(doc);
          break;
        case "leave":
          page.shut();
          break;
        case "close":
          page.shut(true);
          break;
        case "cancel":
          page.cancel(doc);
          break;
        case "remove":
          beforeRemove = structuredClone(dc.commentsOn(current));
          restored = false;
          page.remove(doc, id);
          break;
        case "undo":
          page.undo(doc, id);
          break;
        case "reload":
          pages[who] = new Comments();
          break;
        case "restart":
          dc.saveComments(true);
          delete globalThis.tcComments;
          for (let i = 0; i < count; i++) pages[i] = new Comments();
          break;
        case "reload both":
          for (let i = 0; i < count; i++) pages[i] = new Comments();
          break;
        case "failed":
          jobs.shift();
          break;
        case "late":
        case "reverse": {
          const job = action === "late" ? jobs.shift() : jobs.pop();
          sent = [job.comment];
          receipt(sent, { key: job.key });
          break;
        }
        case "inbox":
        case "queue":
        case "send":
          sent = action === "inbox" ? dc.unsentOn(doc).filter((c) => !going(doc, c)) : page.take(doc);
          checkSend(sent, action === "inbox" ? inbox(history) : toSend(history), action);
          if (action === "queue") jobs.push(...sent.map((comment) => ({ comment, key: doc.key })));
          else if (sent.length) receipt(sent);
          break;
      }
    } catch (error) {
      if (error !== stopped) throw error;
      interrupted = true;
    } finally {
      delete host[hook];
    }
    if (sample && !interrupted) delete step.stop;
    else if (Boolean(stop) !== interrupted) throw new Error(`missed stop at ${action} ${nth}`);
    if (!(interrupted && action === "restart")) did(history, step, sent ? undefined : step.stop);
    // A refused Undo still counts immediately. A subsequent save or
    // reload must give us the same record, too.
    if (action === "undo") restored = steps[index - 1]?.action === "remove" && steps[index - 1].who === who;
    else if (!["save", "restart", "reload", "reload both"].includes(action)) restored = false;
    if (restored && !isDeepStrictEqual(dc.commentsOn(current), beforeRemove))
      faults.push(`Remove then Undo changed the record at ${action}`);
    if (moving) {
      current = { ...current, key: keyNow(original.key) };
      if (!interrupted && current.key !== "~/docs/sub/walk.md") faults.push("move never reached the destination");
    }
    if (action !== "sidebar move" && action !== "rename") {
      doc = current;
      const next = steps[index + 1];
      for (const [window, p] of pages.entries()) if (!next?.beforeRedraw || next.who !== window) p.ready(doc);
    }
    if (sample) {
      const next = available(index + 1);
      if (faults.length) break;
      sample(next);
    }
  }
  function available(length) {
    const choices = [];
    // The expectation comes solely from successful user actions. Check
    // even while a replacement is hiding the saved words from Send.
    if (history.accepted) {
      const saved = dc.commentsOn(current).list.find((c) => c.id === id);
      if (saved?.text !== history.accepted) faults.push(`Saved words expected ${history.accepted}, saw ${saved?.text}`);
    }
    if (history.words && history.words !== history.accepted) {
      const shown = pages[0].all(current).find((c) => c.id === id);
      if (shown?.text !== history.words) faults.push(`Draft expected ${history.words}, saw ${shown?.text}`);
    }
    checkSend(
      dc.unsentOn(current).filter((c) => !going(current, c)),
      inbox(history),
      "Inbox",
    );
    if (original.key !== current.key)
      checkSend(
        dc.unsentOn(original).filter((c) => !going(original, c)),
        inbox(history),
        "Inbox before refresh",
      );
    for (const [who, p] of pages.entries()) {
      p.since = going;
      p.look(doc);
      const rows = [...p.now.values()].flat().filter((r) => !r.leaves);
      const choose = (action, words) => choices.push({ action, who, words });
      if (p.box) {
        choose("type", `Typed ${length + 1}`);
        choose("letters", ` more${length + 1}`);
        if (pages[1 - who]?.box && history.accepted && history.words && !history.mark)
          choose("letters then other cancel", ` more${length + 1}`);
        if (p.input.value()) {
          choose("clear", "");
          choose("backspace");
          choose("cut and mistype");
        }
        choose("close");
        choose("add");
        choose("leave");
        choose("cancel");
        if (history.accepted) choose("remove");
      } else if (rows.some((r) => !r.removed)) {
        choose("open");
        choose("remove");
      }
      const undo = rows.filter((r) => r.removed && r.c.id === id),
        reasons = rows
          .filter((r) => r.removed && r.c.id !== id)
          .map((r) => r.c.text)
          .sort();
      if (JSON.stringify(reasons) !== JSON.stringify([...history.reasons[who]].sort()))
        faults.push(`Reason Undo in ${who} expected ${history.reasons[who]}, saw ${reasons}`);
      if (undo.length) choose("undo");
      const held = p.removed.filter((r) => r.comment.id === id);
      if (held.length !== history.recoverable[who].length)
        faults.push(`Window ${who} kept ${held.length} of ${history.recoverable[who].length} removals`);
      for (const [index, expected] of history.recoverable[who].entries()) {
        const back = held[index];
        const reachable = [back?.comment.text];
        if (back?.record)
          for (const { item } of [...back.record.list, ...back.record.drafts])
            if (item.id === id) reachable.push(item.text.trim());
        if ([expected.accepted, expected.words].some((w) => w && !reachable.includes(w)))
          faults.push(`Undo in ${who} expected ${JSON.stringify(expected)}, saw ${JSON.stringify(reachable)}`);
      }
      const offered = toRecover(history, who);
      if (!p.box && undo.length !== Number(!!offered)) faults.push(`Wrong Undo count in ${who}`);
      if (undo.length && undo[0].c.text !== (offered?.words ?? offered?.accepted))
        faults.push(`Wrong Undo preview in ${who}`);
      if (rows.filter((r) => r.c.id === id && !r.removed).length > 1) faults.push(`Duplicate comment in ${who}`);
      choose("send");
      if (toSend(history)) choose("queue");
      choose("reload");
      choose(p.box ? "reopen" : "revisit");
    }
    if (!length && kind === "editing") choices.push({ action: "old cancel", who: 0 });
    if (!length && ["editing", "saved", "sent"].includes(kind)) choices.push({ action: "old remove", who: 0 });
    if (retryMove) choices.push({ action: "retry move", who: 0 });
    else if (current.key === original.key)
      for (const action of ["sidebar move", "Docs move", "rename"]) choices.push({ action, who: 0 });
    if (current.blocks.some((b) => b.text === "One")) choices.push({ action: "change heading", who: 0 });
    if (current.blocks.some((b) => b.text === "First part.")) choices.push({ action: "change paragraph", who: 0 });
    if (count === 2 && !host.state.terminals.length) choices.push({ action: "other account", who: 1 });
    if (inbox(history)) choices.push({ action: "inbox", who: 0 });
    if (jobs.length)
      for (const action of jobs.length > 1 ? ["reverse", "late", "failed"] : ["late", "failed"])
        choices.push({ action, who: 0 });
    choices.push({ action: "restart", who: 0 });
    if (count === 2) choices.push({ action: "reload both", who: 0 });
    return choices;
  }
  choices = available(steps.length);
  const names = new Map();
  const state =
    sample || leaf
      ? null
      : JSON.stringify(
          [
            doc.key,
            current.key,
            host.state.shared[MOVED],
            retryMove,
            host.state.shared["tc.docs.listed"],
            current.blocks.map((b) => b.text),
            host.state.terminals.length,
            host.state.shared[CKEY],
            globalThis.tcComments?.now,
            history,
            jobs,
            pages.map((p) => [p.box && [p.source, p.box.text, p.box.isTaken, !!p.box.typed], p.ownMark, p.removed]),
          ],
          (k, v) =>
            k === "on"
              ? [v.index, v.key, v.section, v.above, v.below]
              : k === "at" || k === "due" || k === "deadline" || k === "sent" || k === "was"
                ? Boolean(v)
                : v === id
                  ? "id"
                  : v,
        ).replace(/Typed \d+|more\d+/g, (w) => {
          if (!names.has(w)) names.set(w, names.size);
          return "word" + names.get(w);
        });
  // A destructive probe is safe here: each continuation starts from a
  // fresh replay. A real Send at any position is checked before its receipt.
  const who = steps.at(-1)?.who ?? 0;
  checkSend(pages[who].take(doc), toSend(history), "Next Send");
  return { faults, choices, writes, state };
}
export const describeStep = ({ action, who, stop, nth }) =>
  `${who ? "B" : "A"} ${action}${stop ? ` ${stop} write ${nth}` : ""}`;
