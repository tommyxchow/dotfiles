// The panels that take your own words, for a test: the real sidebar and the real Home beside each other, the real activity log, and an HQ and a
// session that answer late, not at all, or close. any-order.test.mjs does things to them at random, every-press.test.mjs one at a time.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { main as activityMain } from "../../bin/activity.mjs";
import { ACTIVITY_DIR, dayFile, dayOf } from "../shared/activity.js";
import { Words, heldIn, wordsIn } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";

const MIN = 60_000,
  claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };

// What asks you: two of HQ's questions, one you answered before and can change, and two requests. `to` is who gets its words.
export const ASKS = {
  "question 10": { to: "hq", says: "menu look (a, pick: sections / b: list)", by: "nav" },
  "question 11": { to: "hq", says: "which font (a, pick: serif / b: sans)", by: "hq" },
  "again 41": { to: "nav" },
  "request 1": { to: "nav", title: "Allow the sites" },
  "request 2": { to: "hq", title: "Sign in there" },
};
// Which of them a part of the screen is about, by its id.
const placeOf = (id = "") => {
  if (/again #41|pick-#41/.test(id)) return "again 41";
  const [, n] = /(?:-|needs-question )(10|11)(?:\||-|$)/.exec(id) ?? [];
  if (n) return `question ${n}`;
  const [, number] = /(?:request|asked)-(\d)(?:-|$)/.exec(id) ?? [];
  return number ? `request ${number}` : null;
};

// `calm` has everything answer, as it does at the end of each round anyway. `message()` says how the next one to a session goes, like "never". Without `home`
// there's only the sidebar: a window's code is 14 MB that Node never lets go, and Home's is half of it. With `asBoard` your requests on Home start as a
// board, and the switch between that and the list is one more thing that's pressed. `extra` are more requests, as the log has them.
export async function begins(
  it,
  { calm = false, message = () => null, home: hasHome = true, asBoard = false, extra = [] } = {},
) {
  const home = tempFolder("any-order-"),
    dir = `${home}/${ACTIVITY_DIR}`,
    words = new Words(),
    wrong = [],
    notes = [],
    got = [], // The messages that arrived: { to, text, at }.
    began = it.now - MIN,
    asked = new Date(began).toISOString(),
    chats = { hq: 1, nav: 1 }, // Which chat each terminal has now. Another agent can start in it, and `/clear` begins another too.
    isCalm = () => calm;
  let board = new Set([10, 11]),
    more = "",
    takes = 0;
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/${dayFile(dayOf(began))}`;
  const lines = [
    ...[1, 2].map((n) => ({
      id: `ask-${n}`,
      at: asked,
      asked,
      ask: "needs-you",
      title: ASKS[`request ${n}`].title,
      by: ASKS[`request ${n}`].to,
      more: "Do it there",
    })),
    {
      id: "d-41",
      at: asked,
      kind: "decided",
      title: "41a: Yes",
      by: "nav",
      more: "41. Push it to main? Picked a, yes, push it.",
      answers: [{ id: "41", key: "board-41", title: "Push it to main?", pick: "a", says: "yes, push it" }],
    },
  ];
  lines.push(...extra.map((one) => ({ at: asked, asked, ask: "needs-you", by: "nav", ...one })));
  writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));

  // What waits for a folder to change, which Herdr says a moment after.
  let watchers = [];
  const changed = (isIt) =>
    it.after(30, () => {
      const [due, rest] = [true, false].map((is) => watchers.filter(({ path }) => isIt(path) === is));
      watchers = rest.filter(({ copy }) => copy === it.copy);
      for (const { copy, done } of due) if (copy === it.copy) done(["x"]);
    });
  const logs = () => readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  // The real command, as a press or an answer runs it.
  const activity = (args) => {
    const was = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE },
      { log, error } = console,
      says = [];
    Object.assign(process.env, { HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", HC_SESSION: "" });
    console.log = () => {};
    console.error = (line) => says.push(line);
    try {
      const code = activityMain(args) ?? 0;
      changed((path) => path.includes(ACTIVITY_DIR));
      return { code, stdout: "", stderr: says.join("\n") };
    } finally {
      Object.assign(process.env, was);
      Object.assign(console, { log, error });
    }
  };
  const never = () => new Promise(() => {}),
    rejects = () => {
      throw new Error("it took too long");
    };
  // A save goes well, is refused, or takes longer than anyone waits: then it was done all the same, at once or once nobody listens, or never.
  const saves = (args, { timeout = 20_000 } = {}) => {
    const how = calm ? "well" : it.some(["well", "well", "well", "well", "well", "refused", "late", "later", "never"]);
    if (how === "refused") return it.answers(200, () => ({ code: 1, stdout: "", stderr: "disk is full" }));
    if (how === "well") {
      let said;
      it.after(150, () => (said = activity(args)));
      return it.answers(200, () => said);
    }
    if (how !== "never") it.after(how === "late" ? 150 : timeout + it.some([500, 9000]), () => activity(args));
    return it.answers(timeout, rejects);
  };
  const live = (to) => host.state.terminals.find(({ address, state }) => address === to && state === "live");
  // A press is for the chat that's there then. A request's note goes again by itself, to whoever has the name by then (did.js).
  const isWritten = words.sends;
  words.sends = (shown) => {
    const press = isWritten.call(words, shown);
    for (const word of shown) if (words.all.has(word)) words.all.get(word).chats = { ...chats };
    return press;
  };
  const otherChat = (to, text) =>
    Words.in(text)
      .filter((word) => {
        const one = words.all.get(word);
        return one?.chats && !one.place.startsWith("request") && one.chats[to] !== chats[to];
      })
      .map((word) => `${word} went to another chat than the one it was pressed for`);
  // A message arrives, finds nobody there, or waits behind a draft for as long as anyone lets it. A panel that goes meanwhile doesn't stop it.
  const sends = (to, text, { timeout = 40_000 } = {}) => {
    wrong.push(...otherChat(to, text)); // As it's handed to herdr-core, which has it from there.
    const how = message() ?? (calm ? 300 : it.some([300, 300, 300, 2500, 12_000, "never", "refused"]));
    if (how === "never") return it.answers(timeout, rejects);
    if (how === "refused") return it.answers(200, () => ({ code: 1, stdout: "", stderr: "no" }));
    let code = 1;
    it.after(how, () => {
      const session = live(to);
      if (!session) return;
      code = 0;
      session.turn = (session.turn ?? 0) + 1;
      got.push({ to, text, at: it.now });
      wrong.push(...words.arrives(text, (place) => to === "hq" || (to === "nav" && ASKS[place].to === "nav")));
    });
    return it.answers(how + 100, () => ({ code, stdout: "", stderr: code ? "no such terminal" : "" }));
  };
  const session = (address, its) => ({
    address,
    name: address,
    state: "live",
    status: "idle",
    program: claude,
    cwd: `/code/${address}`,
    created_ms: 1,
    turn: 1,
    ...its,
  });
  const sessions = {
    hq: session("hq", { labels: { "tc.agent": "hq" } }),
    nav: session("nav", { parent: "hq", status: "working" }),
  };
  host.reset({
    home,
    focused: { tab: "t1", pane: "p2" },
    panes: [
      { pane: "p1", tab: "t1", terminal: "hq" },
      { pane: "p2", tab: "t1", mod: "tc-docs" },
    ],
    spaces: [{ id: "s1", name: "app", active: true, folder: "/code", tabs: [{ id: "t1", name: "1" }] }],
    props: { part: "inbox" },
    sidebarWidth: 362,
    shared: { "tc.docs.shows": { t1: "home" }, "tc.side.picks": { from: began - 60 * MIN, its: {} } },
    terminals: [sessions.hq, sessions.nav],
    agents: [],
    exec: (command, args, opts) =>
      command === "node" && args[0].endsWith("/bin/activity") ? saves(args.slice(1), opts) : never(),
    hc: (args, opts) => (args[0] === "send" ? sends(args[1], args[2], opts) : Promise.resolve({ code: 0, stdout: "" })),
    boxes: () => (calm || it.chance(0.9) ? "empty" : "draft"),
    chats: (address) => ({ pid: address === "hq" ? 1 : 2, id: `${address}-${chats[address]}` }),
    arrived: (to, since, text) =>
      got.some((one) => one.to === to && one.at >= Number(since) && one.text.trim() === text.trim()) ? "yes" : "no",
    notify: ({ title }) => notes.push(title),
    readTextFile: async (path) => {
      if (path.endsWith("/board.md"))
        return `## Needs you\n${[...board].map((n) => `- ${n}. ${ASKS[`question ${n}`].by}: ${more}${ASKS[`question ${n}`].says}.\n`).join("")}\n## Workers\n`;
      return path.endsWith(".jsonl") ? readFileSync(path, "utf8") : null;
    },
    watchFolder: (path) => {
      const waits = new Promise((done) =>
        watchers.push({ path: String(path).replaceAll("\\", "/"), copy: it.copy, done }),
      );
      return Object.assign(waits, { cancel() {} });
    },
    localStorage: { active: "home", ...(asBoard && { "home.asked": "board" }) },
  });
  await it.starts({ restart: true });
  const made = async (load, path, cx) => {
    const { default: View } = await load(path),
      view = new View();
    view.init(null, cx);
    return view;
  };
  const side = await it.add((cx, load) => made(load, "mods/tc-side/main.js", cx));
  const docs =
    hasHome &&
    (await it.add(async (cx, load) => {
      const view = await made(load, "mods/tc-docs/main.js", cx);
      Object.assign(view, { width: 1490, height: 1000 });
      view.isIn("p2");
      return view;
    }));
  await it.pass(2500);

  const show = (part) => `${part.panel === side ? "Inbox" : "Home"} ${part.id.replace(/\|.*\|[^-]*/, "")}`,
    about = (place, panel) => it.all(({ id }) => placeOf(id) === place, panel),
    // Without what a request's row says of a note that's on its way already.
    shownOf = (place, panel) => {
      const isOut = new Set(
        (host.state.shared["tc.asks.words"]?.pressed ?? [])
          .filter(({ out }) => out)
          .flatMap((one) => Words.in(one.words)),
      );
      return Words.in(
        about(place, panel)
          .map((part) => wordsIn(part))
          .join(" "),
      ).filter((word) => !isOut.has(word));
    },
    boxOf = (place, panel) => about(place, panel).find(({ id }) => id.startsWith("own-")),
    // Where a key would go now.
    where = () => {
      const { box, panel } = it.keyboard ?? {};
      return box ? (it.all((part) => part.box === box, panel).length ? placeNow(box, panel) : null) : null;
    },
    placeNow = (box, panel) => {
      const own = it.all((part) => part.id?.startsWith("own-") && has(part, box), panel)[0];
      return own ? placeOf(own.id) : null;
    },
    has = (part, box) => part.box === box || part.parts.some((one) => has(one, box));
  // What was pressed since the last draw: a key after that is for nobody, or for what's there next.
  let closed = null;
  const settled = new Map(); // The last press on each request.
  const types = async () => {
    const place = where(),
      { panel } = it.keyboard ?? {};
    if (!place) return false;
    const word = words.next(),
      isLate = closed === place || (closed === "answers" && !place.startsWith("request")); // A press closes every box for the same thing, in whichever panel.
    words.typed(word, place, { late: isLate });
    if (!(await it.type(word))) words.all.get(word).is = "late";
    return `${word} in ${panel === side ? "Inbox" : "Home"}'s ${place}${isLate ? " after the press" : ""}`;
  };
  // The heading of an answer you're changing, and Escape there, close it as "Keep it as it is" does, and any other question's just folds.
  const setsAside = (place, isOpen) => {
    const aside = Object.entries(host.state.shared["tc.side.answers"]?.shelved ?? {}).filter(
        ([id]) => (/again #41/.test(id) ? "again 41" : `question ${/\|(\d+)\|/.exec(id)?.[1]}`) === place,
      ),
      its = aside.flatMap(([, note]) => Words.in(note)).filter((word) => words.all.get(word)?.is !== "dropped");
    if (!isOpen && !its.length) return;
    words.drops(its, place);
    closed = place;
  };
  // What pressing it means for the words. Read before it's done, as they were on screen.
  const pressing = (part) => {
    const { id, panel } = part,
      place = placeOf(id),
      shown = place ? shownOf(place, panel) : [];
    if (id === "send-all") {
      const all = Object.keys(ASKS).flatMap((one) => shownOf(one, side));
      return () => (words.sends(all.filter((word) => words.all.get(word)?.is !== "dropped")), (closed = "answers"));
    }
    // One whose question is gone has its words in a row of its own.
    if (/^send-left-/.test(id)) {
      const row = it.at(id.replace("send-left-", "left-over-"), panel);
      return () => words.sends(Words.in(row && wordsIn(row)));
    }
    if (/^(send-|needs-question .*-send$)/.test(id)) return () => (words.sends(shown), (closed = place));
    if (/^keep-/.test(id)) return () => (words.drops(shown, place), (closed = place));
    if (/^question-row-/.test(id)) {
      const isOpen = about(place, panel).some((one) => /^keep-/.test(one.id));
      return () => setsAside(place, isOpen);
    }
    if (/-undo$/.test(id))
      return () => {
        if (notes.includes("Too late to undo")) return;
        const its = words.sentBy(settled.get(place));
        words.back(its);
        for (const word of its) words.all.get(word).pressed--; // So a press after it still sends them just once.
      };
    if (/^(request|asked)-\d-(did|later|dropped|drop|done)$/.test(id))
      return () => {
        settled.set(place, words.sends(shown));
        closed = place;
      };
    if (/^words-back-/.test(id)) return () => (words.back(words.of(place, "dropped")), (closed = place));
    return () => {};
  };
  const presses = async (part, e) => {
    if (!part) return false;
    const then = pressing(part);
    notes.length = 0;
    if (!(await it.press(part, e))) return false;
    then();
    let said = show(part);
    if (it.chance(0.4)) {
      const typed = await types();
      if (typed) said += `, then ${typed}`;
    }
    await looks();
    return said;
  };
  // Then the window is drawn, right away or not much later.
  const looks = async () => {
    await it.pass(it.some([20, 20, 40, 700]));
    closed = null;
  };
  const pressable = (like, panel) => it.all(({ id, on }) => on.on_click && like.test(id ?? ""), panel);
  const SENDS = /^(send-|needs-question .*-send$)/,
    SETTLES = /^(request|asked)-\d-(did|later|dropped|drop|done)$/;

  const ROWS = /^(question-row-.*|request-\d-row|pick-#41|asked-\d|needs-question .*-card)$/;
  // One of the things that ask you, in one of the panels, opened by its row where its box isn't there.
  const opened = async (places = Object.keys(ASKS)) => {
    const place = it.some(places),
      panel = place === "again 41" ? side : it.some([side, docs]),
      own = () => about(place, panel).find(({ id, on }) => on.on_click && id.startsWith("own-"));
    if (!own()) {
      const row = about(place, panel).find(({ id, on }) => on.on_click && ROWS.test(id));
      if (!row || !(await it.press(row))) return null;
      await it.pass(it.some([40, 400]));
    }
    return own() && { place, panel, own: own() };
  };
  const writes = async (places) => {
    const its = await opened(places);
    if (!its) return null;
    await it.press(its.own);
    await it.pass(40);
    const typed = await types();
    if (!typed) return null;
    await it.pass(it.some([0, 0, 40, 700, 2000]));
    return { ...its, said: typed };
  };
  // Something pressed in what's about one of these, after words of yours or without.
  const pressesIn = async (places, like) => {
    const its = it.chance(0.6) ? await writes(places) : await opened(places);
    if (!its) return false;
    const part = it.some(pressable(like, its.panel).filter(({ id }) => placeOf(id) === its.place)),
      said = await presses(part);
    return said && (its.said ? `${its.said}, then ${said}` : said);
  };
  const REQUESTS = ["request 1", "request 2"];

  const answersNow = () => host.state.shared["tc.side.answers"] ?? {};
  // An answer that went whole, and is one of yours to send again.
  const isBack = () => {
    const { said = {}, out = {} } = answersNow(),
      going = JSON.stringify(out);
    return Object.values(said).flatMap(({ note, sent, was }) => {
      const its = Words.in(note);
      if (sent || was || !its.length || going.includes(JSON.stringify(note.trim()).slice(1, -1))) return [];
      return its.every((word) => words.all.get(word)?.went.length)
        ? [`${its} went, and is an unsent answer again`]
        : [];
    });
  };

  const does = {
    opens: () => presses(it.some(pressable(ROWS))),
    writes: async () => (await writes())?.said ?? false,
    types: async () => {
      const typed = await types();
      await it.pass(it.some([0, 30, 700]));
      return typed;
    },
    picks: () => presses(it.some(pressable(/^(choice-|needs-question .*-answer-)/))),
    sends: () => presses(it.some(pressable(SENDS))),
    settles: () => pressesIn(REQUESTS, SETTLES),
    undoes: () => presses(it.some(pressable(/-undo$/))),
    keeps: () => pressesIn(["again 41", "again 41", "question 10"], /^keep-/),
    sendsChange: () => pressesIn(["again 41"], SENDS),
    putsBack: () => presses(it.some(pressable(/^words-back-/))),
    enters: async () => {
      const place = where(),
        { panel } = it.keyboard ?? {};
      if (!place) return false;
      const shown = shownOf(place, panel);
      await it.enter();
      settled.set(place, words.sends(shown));
      closed = place;
      const typed = it.chance(0.5) && (await types());
      await looks();
      return `in ${panel === side ? "Inbox" : "Home"}'s ${place}${typed ? `, then ${typed}` : ""}`;
    },
    escapes: async () => {
      const place = where(),
        { panel } = it.keyboard ?? {};
      if (!place) return false;
      await it.key("escape");
      setsAside(place, place === "again 41");
      const typed = it.chance(0.5) && (await types());
      await looks();
      return `in ${panel === side ? "Inbox" : "Home"}'s ${place}${typed ? `, then ${typed}` : ""}`;
    },
    waits: async () => {
      const ms = it.some([100, 1000, 3000, 8000, 30_000]);
      await it.pass(ms);
      return `${ms} ms`;
    },
    // Two updates close together can start one copy twice.
    updates: async () => {
      await it.starts();
      const isTwice = it.chance(0.25);
      if (isTwice) {
        await it.pass(it.some([0, 20, 300]));
        await it.starts({ isNew: false });
      }
      await it.pass(it.some([20, 400, 3000]));
      return isTwice ? "twice" : undefined;
    },
    // Herdr closes with nothing half typed, as it does for an update of its own.
    restarts: async () => {
      await it.pass(2500);
      // What was typed while another answer was on its way is only in its box until that has gone, and that's gone with Herdr.
      const { out = {} } = answersNow(),
        isBehind = (place) => Boolean(place === "again 41" ? out["again #41"] : !place.startsWith("request") && out.hq),
        lasts = { ...kept(), boxes: null, told: null, facts: null };
      for (const [word, one] of words.all)
        if (one.is === "draft" && isBehind(one.place) && !heldIn(lasts, word).length) one.is = "late";
      await it.starts({ restart: true });
      await it.pass(it.some([400, 3000]));
    },
    closes: async () => {
      const [name] = it.some(Object.entries(sessions)),
        isThere = Boolean(live(name));
      host.state.terminals = host.state.terminals.filter(({ address }) => address !== name);
      if (!isThere) host.state.terminals.push(sessions[name]);
      await it.pass(it.some([300, 3000]));
      return `${name} ${isThere ? "goes" : "comes back"}`;
    },
    switches: async () => {
      const name = it.some(["hq", "nav"]);
      chats[name]++;
      await it.pass(it.some([20, 300, 3000]));
      return `${name} has another chat`;
    },
    // HQ writes its board: a question it has the answer to goes, and one can get other words.
    ...(asBoard && { switches: () => presses(it.some(pressable(/^asked-as-(list|board)$/, docs))) }),
    boards: async () => {
      const said = [10, 11].find(
        (n) => board.has(n) && got.some(({ text }) => new RegExp(`^${n}[ab:]`, "m").test(text)),
      );
      if (said) board.delete(said);
      else more = more ? "" : "now that search is in, ";
      changed((path) => !path.includes(ACTIVITY_DIR));
      await it.pass(2500);
      return said ? `takes ${said}` : "in other words";
    },
    changes: async () => {
      const n = it.some([1, 2]);
      activity(["ask", String(n), "needs-you", `Step ${takes++}`, "--step", "Paste it"]);
      await it.pass(2500);
      return `request ${n}`;
    },
  };
  // Everything that could still have a word.
  const kept = () => ({
    shared: host.state.shared,
    stored: localStorage.store,
    told: globalThis.tcTold?.by,
    facts: globalThis.tcKept?.facts,
    boxes: it.boxes.map(({ box }) => box.value()),
    log: logs().map((one) => readFileSync(`${dir}/${one}`, "utf8").replaceAll("\\n", " ")),
  });
  const BOXES = /^(own-|question-row-|request-\d-row|asked-\d$|needs-question .*-card)/;
  return {
    does,
    kept,
    // For a test that does one thing at a time.
    by: { side, docs, about, boxOf, got, sessions, activity, ROWS },
    often: {
      writes: 6,
      types: 4,
      sends: 4,
      settles: 5,
      undoes: 5,
      keeps: 4,
      enters: 4,
      escapes: 3,
      putsBack: 6,
      waits: 3,
      switches: 2,
      picks: 2,
      opens: 2,
      ...(asBoard && { switches: 3 }),
    },
    wrong: () => {
      const shown = it.all(({ id }) => placeOf(id) && BOXES.test(id));
      return [
        ...wrong,
        ...isBack(),
        ...words.wrong({
          boxes: shown.map((part) => wordsIn(part)).join(" "),
          toSend: [
            ...shown.map((part) => wordsIn(part, true)),
            ...Object.values(host.state.shared["tc.asks.words"]?.drafts ?? {}).map((one) => one.words),
          ].join(" "),
          kept: kept(),
          leaves: (place) => place.startsWith("request"),
        }),
      ];
    },
    ends: async () => {
      calm = isCalm() || true;
      host.state.terminals = [sessions.hq, sessions.nav];
      await it.pass(4 * MIN);
      const out = [...wrong];
      // What didn't go is still there to see, once what it's for is open.
      const up = new Set();
      for (const place of Object.keys(ASKS)) {
        if (!boxOf(place, side)) {
          const [row] = about(place, side).filter(
            ({ id, on }) => on.on_click && /^(question-row-|request-\d-row|pick-)/.test(id),
          );
          if (row) await it.press(row);
          await it.pass(100);
        }
        for (const word of Words.in(wordsIn(it.screens.get(side)))) up.add(word);
      }
      // A request that's put off, or whose session has it now, has its draft all the same.
      for (const word of Words.in(JSON.stringify(host.state.shared["tc.asks.words"] ?? {}).replaceAll("\\n", " ")))
        up.add(word);
      const log = kept().log.join("");
      for (const [word, one] of words.all) {
        if (one.went.length || ["late", "dropped"].includes(one.is)) continue;
        if (!up.has(word) && !new RegExp(`\\b${word}\\b`).test(log))
          out.push(`${word} (${one.place}, ${one.is}) is nowhere to be seen`);
      }
      void docs;
      return out;
    },
  };
}
