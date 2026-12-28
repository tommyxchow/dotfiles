// What Send takes along, for a test: the real sidebar and the real Home beside each other, on docs with questions and comments that change under
// them the way Docs changes them, and sessions that answer late or never, get another name, or are replaced by one with their name.
// sends-any-order.test.mjs does things to them at random.
//
// What a press confirms is each answer it sends and each comment that stood on its doc then, just as it said it (481a, 12/27). So each comment has
// a word of its own for each thing it ever said (`c3v2`), each pick is one of its own, and the books say when each stood and was pressed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ACTIVITY_DIR, dayFile, dayOf } from "../shared/activity.js";
import { host } from "./fake-host.mjs";
import { tempFolder } from "./temp-folder.mjs";

const MIN = 60_000,
  GRACE = 500, // From the last look at what it takes until it's handed over.
  SEEN = 3000, // Until every panel has seen a comment.
  claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };
const wordsOf = (text) => [...new Set(String(text ?? "").match(/\bc\d+v\d+\b/g))];
const DOCS = [
  { name: "plan", title: "Plan", to: "nav", asks: ["1", "2"] },
  { name: "report", title: "Report", to: "hq", asks: ["3"] },
  { name: "notes", title: "Notes", to: "nav", asks: [] },
];

export async function begins(it, { calm = false } = {}) {
  const home = tempFolder("your-sends-"),
    began = it.now - MIN,
    wrong = [],
    said = new Map(), // Each version of a comment: { doc, from, until, presses: [{ at, to, chat, isSure }], went, excused }.
    asked = new Map(["1", "2", "3"].map((n) => [n, { letter: null, since: 0, round: 0, presses: [] }])), // What's picked on each question now.
    went = new Map(), // How often each pick went, by its question, letter and round,
    refused = new Set(), // and those whose message was refused, or never said.
    comments = new Map(), // What each comment says now, by its id: { doc, word, open }.
    chats = { hq: 1, nav: 1, nav2: 1 },
    pids = {}, // Which program it is, by its terminal, and
    tellsAt = {}, // When a chat that just began writes down which it is, by its terminal.
    sessions = {};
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
    labels: { ...its.labels, "tc.session": `${address}-${chats[address] ?? 1}` },
  });
  sessions.hq = session("hq", { labels: { "tc.agent": "hq" } });
  sessions.nav = session("nav", { parent: "hq" });
  let draftTill = {},
    made = 0;
  const docs = DOCS.map(({ name, title, to, asks }) => ({
    key: `~/docs/${name}/plan.md`,
    path: `${home.replaceAll("\\", "/")}/docs/${name}/plan.md`,
    title,
    at: began,
    needs: asks.length > 0,
    whole: true,
    to: { address: to, name: to },
    questions: asks.map((id) => ({
      key: `k${id}`,
      id,
      title: `Question ${id}?`,
      options: ["a", "b"].map((letter) => ({
        letter,
        label: `Choice ${letter}`,
        why: "",
        recommended: letter === "a",
      })),
    })),
  }));
  const shared = () => host.state.shared,
    kept = (doc) => ({ list: [], drafts: [], gone: [], ...shared()["tc.docs.comments"]?.[doc.key] }),
    keeps = (doc, change) => {
      host.state.shared = {
        ...shared(),
        "tc.docs.comments": { ...shared()["tc.docs.comments"], [doc.key]: { ...kept(doc), ...change } },
      };
    },
    publishes = () => {
      host.state.shared = {
        ...shared(),
        "tc.docs.questions": docs.filter(({ questions }) => questions.length).map((doc) => ({ ...doc })),
        "tc.docs.commented": docs.map(({ key, path, title, to }) => ({ key, path, title, to })),
      };
    };
  const isClaude = (address) => host.state.terminals.find((k) => k.address === address)?.program.key === "claude";
  const live = (address) => host.state.terminals.find((k) => k.address === address && k.state === "live");
  // The answers in a message, each { n, letter }. Those of one doc are side by side, like "1a 2a".
  const answersIn = (text) =>
    [
      ...String(text)
        .split("\n\nAnswered in the sidebar.")[0]
        .matchAll(/\b([123])([ab])\b/g),
    ].map(([, n, letter]) => ({ n, letter, key: `${n}${letter} (round ${asked.get(n).round})` }));
  // A message as it's handed over, which is what it is from there on.
  const handsOver = (to, text) => {
    // One pressed before a new program had written down its chat is for that program, whichever chat it has by then (deliver.js).
    const isFor = (press) =>
      press.to === to && (press.chat === chats[to] || (press.isUntold && press.program === (pids[to] ?? 0)));
    if (/^(?:.*: )?41[ab]\b/m.test(text) && to !== "hq")
      wrong.push(`41 went to ${to}, and only HQ hears of a change to it`);
    for (const word of wordsOf(text)) {
      const { presses, until } = said.get(word);
      if (!presses.length) wrong.push(`${word} went, and no Send was pressed with it`);
      else if (!presses.some(isFor))
        wrong.push(`${word} went to ${to} (chat ${chats[to]}), pressed for ${JSON.stringify(presses)}`);
      else if (until !== null && until < it.now - GRACE && !presses.some(({ at }) => at > until))
        wrong.push(`${word} went ${it.now - until} ms after it had changed`);
    }
    for (const { n, letter, key } of answersIn(text)) {
      const presses = asked.get(n).presses.filter(({ letters }) => letters.includes(letter));
      if (!presses.length) wrong.push(`${key} went, and no Send was pressed with it`);
      else if (!presses.some(isFor))
        wrong.push(`${key} went to ${to} (chat ${chats[to]}), pressed for ${JSON.stringify(presses)}`);
      else if (!presses.some(({ until = Infinity }) => until >= it.now - 3 * GRACE))
        wrong.push(`${key} went after another was picked`);
    }
  };
  const excuse = (text) => {
    for (const word of wordsOf(text)) said.get(word).isRefused = true;
    for (const { key } of answersIn(text)) refused.add(key);
  };
  // What's on its way to a session that ended, or has another chat, comes back.
  const excuseTo = (address) => {
    for (const one of [...said.values(), ...[...asked.values()].flatMap(({ presses }) => presses)])
      for (const press of one.presses ?? [one]) if (press.to === address) press.isSure = false;
  };
  const arrives = (text) => {
    for (const word of wordsOf(text)) {
      const one = said.get(word);
      if (++one.went > 1 && !one.excused) wrong.push(`${word} went twice`);
    }
    for (const { n, letter, key } of answersIn(text)) {
      went.set(key, (went.get(key) ?? 0) + 1);
      if (went.get(key) > 1) wrong.push(`${key} went twice`);
      for (const press of asked.get(n).presses) if (press.letters.includes(letter)) press.isSure = false; // It got there.
    }
  };
  // What's picked, as it's saved. Another pick, or the question asked again, ends what was pressed before.
  const stands = () => {
    for (const { key, path, questions } of docs)
      for (const { id: n } of questions) {
        const there = shared()["tc.docs.answers"]?.[key]?.said?.[`k${n}`],
          letter = there?.pick ?? null,
          one = asked.get(n);
        void path;
        if (letter === one.letter) continue;
        for (const press of one.presses) if (!press.letters.includes(letter)) press.until ??= it.now;
        Object.assign(one, { letter, since: it.now, round: one.round + 1 });
      }
  };
  const got = [];
  const sends = (to, text, { timeout = 40_000 } = {}) => {
    handsOver(to, text);
    const how = calm ? 300 : it.some([300, 300, 300, 300, 2500, 12_000, "never", "refused"]);
    if (typeof how !== "number") excuse(text);
    if (process.env.SAYS === "2")
      console.log(`      to ${to}, ${how}: ${[...answersIn(text).map(({ key }) => key), ...wordsOf(text)].join(", ")}`);
    if (how === "never")
      return it.answers(timeout, () => {
        throw new Error("it took too long");
      });
    if (how === "refused") return it.answers(200, () => ({ code: 1, stdout: "", stderr: "no" }));
    let code = 1;
    it.after(how, () => {
      if (!live(to)) return excuse(text);
      code = 0;
      live(to).turn++;
      got.push({ to, text, at: it.now });
      arrives(text);
    });
    return it.answers(how + 100, () => ({ code, stdout: "", stderr: code ? "no such terminal" : "" }));
  };
  const never = () => new Promise(() => {}),
    day = `${home}/${ACTIVITY_DIR}`,
    then = new Date(began).toISOString();
  mkdirSync(day, { recursive: true });
  // One you answered before and can change.
  writeFileSync(
    `${day}/${dayFile(dayOf(began))}`,
    `${JSON.stringify({ id: "d-41", at: then, kind: "decided", title: "41a: Yes", by: "nav", more: "41. Push it to main? Picked a, yes, push it.", answers: [{ id: "41", key: "board-41", title: "Push it to main?", pick: "a", says: "yes, push it" }] })}\n`,
  );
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
    terminals: Object.values(sessions),
    agents: [],
    exec: (command, args) =>
      command === "node" && args[0].endsWith("/bin/activity")
        ? it.answers(200, () => ({ code: 0, stdout: "", stderr: "" }))
        : never(),
    hc: (args, opts) => (args[0] === "send" ? sends(args[1], args[2], opts) : Promise.resolve({ code: 0, stdout: "" })),
    boxes: (address) => (!calm && it.now < (draftTill[address] ?? 0) ? "draft" : "empty"),
    chats: (address) => ({
      pid: address.length * 100 + (pids[address] ?? 0),
      id: it.now < (tellsAt[address] ?? 0) || !isClaude(address) ? null : `${address}-${chats[address]}`,
    }),
    arrived: (to, since, text) =>
      got.some((one) => one.to === to && one.at >= Number(since) && one.text.trim() === text.trim()) ? "yes" : "no",
    readTextFile: async (path) => (path.endsWith(".jsonl") ? readFileSync(path, "utf8") : null),
    localStorage: { active: "home" },
  });
  publishes();
  it.isBrisk = true;
  await it.starts({ restart: true });
  const makes = async (load, path, cx) => {
    const { default: View } = await load(path),
      view = new View();
    view.init(null, cx);
    return view;
  };
  // A Send of this very moment hasn't begun, and Herdr says nothing to a panel as it goes. So it doesn't go, and says so after an update.
  const cuts = () => {
    for (const press of booked) if (it.now - press.at < 40) press.isSure = false;
  };
  const sidebar = () => it.add((cx, load) => makes(load, "mods/tc-side/main.js", cx)),
    side = await sidebar(),
    page = await it.add(async (cx, load) => {
      const view = await makes(load, "mods/tc-docs/main.js", cx);
      Object.assign(view, { width: 1490, height: 1000 });
      view.isIn("p2");
      return view;
    }),
    other = process.env.WINDOWS === "2" || (!process.env.WINDOWS && it.chance(0.3)) ? await sidebar() : null;

  // ---- comments, as Docs has them

  const saysNew = (doc, id, version) => {
    const word = `${id}v${version}`;
    said.set(word, { doc, isComment: true, from: it.now, until: null, presses: [], went: 0 });
    return word;
  };
  const ends = (word) => {
    const one = said.get(word);
    one.until ??= it.now;
  };
  const on = { kind: "text", key: "k", text: "The rows are tight.", index: 3, section: "Looks" };
  const adds = (doc = it.some(docs)) => {
    const id = `c${++made}`,
      word = saysNew(doc, id, 1);
    comments.set(id, { doc, version: 1, word });
    keeps(doc, { list: [...kept(doc).list, { id, on, text: `${word} is mine.` }] });
    return word;
  };
  const mine = (isOpen) => [...comments].filter(([, one]) => Boolean(one.typed) === isOpen);
  // As Docs saves one that was edited: it's to send again, whatever had gone.
  const says = (id, word) => {
    const one = comments.get(id);
    ends(one.word);
    Object.assign(one, { word, typed: null, version: one.version + 1 });
    keeps(one.doc, {
      list: kept(one.doc).list.map((c) =>
        c.id === id ? { id, on, text: `${word} is mine.`, was: c.sent ?? c.was } : c,
      ),
    });
  };

  // ---- presses

  const askOf = (id = "") => {
    const n = /[#-]k(\d)(?:-|$)/.exec(id)?.[1],
      doc = docs.find(({ questions }) => questions.some((q) => q.id === n));
    return doc ? { doc, n } : null;
  };
  const SENDS = /^(send-(?!failed|missed|left)|needs-question .*-send$)/;
  const onHome = new Map(); // What was last picked there, which the sidebar saves a moment later: { letter, at }.
  // Each comment that stands goes along with an answer to its doc.
  // What the button says it sends, as { asks, ways }: less than all there is where some of that is on its way already, or has to wait for what is.
  const saysOn = ({ id, panel }) => {
    const { n } = askOf(id) ?? {};
    if (panel === page) {
      const item = globalThis.tcTold.by.get("tc.home.needs")?.items.find((one) => one.id.endsWith(`#k${n}`));
      // What its card has drawn is what a press there confirms, also right after another window changed it.
      const drawn = item && [...page.view.home.typing.shown.values()].find((one) => one.item.id === item.id);
      return { asks: { [`k${n}`]: drawn?.picked ?? null }, ways: item?.answer?.ways ?? [] };
    }
    const { inbox } = panel.view,
      path = /^send-comments-(.*)/.exec(id)?.[1],
      { group } =
        inbox
          .answers()
          .groups.flatMap((group) => group.asks.map(({ key }) => ({ group, key })))
          .find(({ key }) => key === `k${n}`) ?? {},
      of = path ? `comments ${path}` : n ? `${group?.id}|k${n}` : null,
      { asks, talks } = inbox.saysOf(path ? [] : inbox.takes(of), of);
    // With the pick, which is saved a moment after you make it.
    return {
      asks: Object.fromEntries(asks.map(({ ask, pick }) => [ask.key, pick && JSON.parse(pick)[0]])),
      ways: talks.flatMap(([, ...ways]) => ways),
    };
  };
  let booked = [], // Those the last press wrote down.
    replacedAt = -Infinity; // Home can still show who a question was for, and then its Send is turned down there.
  const confirms = (its, talks, { asks, ways }) => {
    const at = it.now,
      books = (one, press) => (one.presses.push(press), booked.push(press)),
      sent = ({ to: { address } }) => ({
        at,
        to: address,
        chat: chats[address],
        ...((at < (tellsAt[address] ?? 0) || !isClaude(address)) && { isUntold: true, program: pids[address] ?? 0 }),
      });
    for (const [word, one] of said)
      if (one.until === null && (talks.includes(one.doc) || its.some(({ doc }) => doc === one.doc)))
        books(one, { ...sent(one.doc), isSure: ways.some((way) => way.includes(` ${word} `)) });
    for (const { doc, n } of its) {
      const { letter, since } = asked.get(n),
        there = onHome.get(n),
        isNew = there && at - there.at < SEEN,
        letters = [letter, isNew && there.letter, asks[`k${n}`]].filter(Boolean),
        { sent: isOver } = shared()["tc.docs.answers"]?.[doc.key]?.said?.[`k${n}`] ?? {};
      if (letters.length)
        books(asked.get(n), {
          ...sent(doc),
          letters,
          isSure: !isNew && !isOver && `k${n}` in asks && at - since > SEEN,
        });
    }
  };
  const pressable = (like, panel) => it.all(({ id, on }) => on.on_click && like.test(id ?? ""), panel);
  const show = ({ id, panel }) =>
    `${panel === side ? "Inbox" : panel === page ? "Home" : "the other Inbox"} ${id.replaceAll(/\S*\/docs\//g, "")}`;
  const looks = () => it.pass(it.some([0, 20, 40, 700]));
  const presses = async (part) => {
    if (!part?.isLive) return false;
    // All that can go with it, by what stood as it was pressed. Send for all takes what's in sight, so a doc's comments may stay.
    const { id } = part,
      one = askOf(id);
    const isHomes = part.panel === page;
    booked = [];
    if (!SENDS.test(id)) {
      if (!(await it.press(part))) return false;
      return show(part);
    }
    const says = saysOn(part);
    if (/^send-comments-/.test(id))
      confirms(
        [],
        docs.filter(({ path }) => id.includes(path)),
        says,
      );
    else if (id === "send-all")
      confirms(
        docs.flatMap((doc) => doc.questions.map(({ id }) => ({ doc, n: id }))),
        docs,
        says,
      );
    else if (one) confirms([one], [], says);
    for (const press of booked) {
      if (isHomes && it.now - replacedAt < SEEN) press.isSure = false;
      press.isHomes = isHomes;
    }
    const downs = () => part.panel.view.inbox?.turnedDown ?? 0,
      had = downs(),
      queued = () => (globalThis.tcTold?.by.get("tc.home.answers") ?? []).length,
      before = queued();
    if (!(await it.press(part))) return false;
    // It says that nothing was sent since something changed right then, or asks for another press.
    if (part.panel === page ? /-send$/.test(id) && queued() === before : downs() > had) {
      for (const press of booked) press.isSure = false;
      return `${show(part)}, turned down`;
    }
    return show(part);
  };
  const changes = {
    adds: () => adds(),
    edits: () => {
      const one = it.some(mine(false));
      if (!one) return false;
      const [id, { word, doc, version }] = one,
        now = saysNew(doc, id, version + 1);
      says(id, now);
      return `${word} says ${now}`;
    },
    // In its box it's still being written, so what it said waits there.
    typesIn: () => {
      const one = it.some(mine(false));
      if (!one) return false;
      const [id, its] = one,
        { word, doc, version } = its;
      its.typed = `${id}v${version + 1}`;
      ends(word);
      keeps(doc, {
        drafts: [...kept(doc).drafts, { id, on, text: `${its.typed} is mine.`, quote: `${word} is mine.`, by: "p9" }],
      });
      return `${its.typed} in the box of ${word}`;
    },
    shuts: () => {
      const one = it.some(mine(true));
      if (!one) return false;
      const [id, its] = one,
        { typed, doc, version } = its;
      keeps(doc, { drafts: kept(doc).drafts.filter((d) => d.id !== id) });
      if (it.chance(0.5)) {
        saysNew(doc, id, version + 1);
        says(id, typed);
        return `${typed} saved`;
      }
      // Cancelled: it says what it said, as another version for the books, since no Send that was pressed before has to take it.
      its.typed = null;
      if (!kept(doc).list.find((c) => c.id === id)?.sent) said.get(its.word).until = null;
      said.get(its.word).excused = true;
      return `${typed} cancelled`;
    },
    removes: () => {
      const one = it.some(mine(false));
      if (!one) return false;
      const [id, { word, doc }] = one;
      ends(word);
      comments.delete(id);
      keeps(doc, { list: kept(doc).list.filter((c) => c.id !== id) });
      return word;
    },
  };
  const change = () => {
    const name = it.some(Object.keys(changes)),
      how = changes[name]();
    return how && `${name} ${how}`;
  };
  // A change to a comment in the same moment as a press is what went wrong most, so it often comes right after one.
  const sendsOne = async (part) => {
    let does = await presses(part);
    if (!does) return false;
    if (it.chance(0.5)) {
      if (it.chance(0.5)) await it.pass(it.some([5, 20, 60]));
      const how = change();
      if (how) does += `, then ${how}`;
    }
    await looks();
    return does;
  };
  const opens = async () => {
    const part = it.some(pressable(/^(question-row-|comments-|pick-#41$|needs-question .*-card$)/));
    const does = await presses(part);
    await it.pass(it.some([40, 400]));
    return does;
  };
  const chooses = async () => {
    const part = it.some(pressable(/^(choice-|needs-question .*-answer-)/));
    if (!part) return false;
    const one = askOf(part.id),
      does = await presses(part);
    if (does && one && part.panel === page) onHome.set(one.n, { letter: part.id.at(-1), at: it.now });
    await it.pass(it.some([20, 300, 1200]));
    return does;
  };
  // The question asks again once it's answered, as another round of the same doc, so there's always something to send.
  const asksAgain = async () => {
    const doc = it.some(docs.filter(({ questions }) => questions.length)),
      answered = Object.keys(shared()["tc.docs.answers"]?.[doc.key]?.said ?? {});
    const isGoing = () =>
      Object.keys(shared()["tc.side.answers"]?.out ?? {}).length || shared()["tc.docs.answers"]?.[doc.key]?.sending;
    if (!answered.length || isGoing()) return false;
    for (const q of doc.questions) {
      const { sent } = shared()["tc.docs.answers"][doc.key].said[q.key] ?? {};
      if (!sent) continue;
      const { [q.key]: _was, ...rest } = shared()["tc.docs.answers"][doc.key].said;
      host.state.shared = {
        ...shared(),
        "tc.docs.answers": {
          ...shared()["tc.docs.answers"],
          [doc.key]: { ...shared()["tc.docs.answers"][doc.key], said: rest },
        },
      };
    }
    stands();
    await it.pass(1500);
    return doc.title;
  };
  const does = {
    opens,
    picks: chooses,
    sends: () => sendsOne(it.some(pressable(SENDS))),
    sendsAll: () => sendsOne(it.some(pressable(/^send-all$/))),
    comments: async () => {
      const how = change();
      if (how) await it.pass(it.some([0, 40, 700, 1500, 3500]));
      return how;
    },
    asksAgain,
    // What you confirmed with an answer that waits behind another of its doc: a comment made between the two, with a change or an update since.
    behind: async () => {
      const [doc] = docs,
        { address } = doc.to,
        part = (n) => it.some(pressable(new RegExp(`^send-(?!comments|all).*k${n}$`)));
      for (const n of [1, 2]) {
        if (part(n)) continue;
        const its = (like) => it.some(pressable(new RegExp(like), side));
        if (!its(`^choice-.*k${n}-`)) await presses(its(`^question-row-.*k${n}$`));
        await it.pass(400);
        await presses(its(`^choice-.*k${n}-`));
        await it.pass(400);
      }
      if (!part(1) || !part(2)) return false;
      draftTill[address] = it.now + 20_000;
      const out = [await presses(part(1))];
      await it.pass(it.some([100, 700]));
      const word = adds(doc);
      await it.pass(700);
      const second = part(2);
      if (!second) return out[0];
      out.push(await presses(second));
      await it.pass(it.some([100, 700]));
      if (it.chance(0.6)) out.push(`update ${await does.updates()}`);
      if (it.chance(0.7)) {
        // In Docs, where one that waits can be picked anew or taken back.
        const { [doc.key]: its } = shared()["tc.docs.answers"] ?? {},
          { k2: was } = its?.said ?? {};
        if (was?.pick && !was.sent) {
          const pick = it.some([null, was.pick === "a" ? "b" : "a"]);
          host.state.shared = {
            ...shared(),
            "tc.docs.answers": {
              ...shared()["tc.docs.answers"],
              [doc.key]: { ...its, said: { ...its.said, k2: { ...was, pick } } },
            },
          };
          stands();
          out.push(`2${pick ?? " taken back"} in Docs`);
        }
      }
      // A later Send would take one that was left without a word, so that's looked at before anything else happens.
      const one = said.get(word);
      await it.pass(2 * MIN);
      // It can still wait behind a message that nothing answers.
      const waits = () => ["talks", "out"].some((of) => Object.keys(shared()["tc.side.answers"]?.[of] ?? {}).length);
      for (let i = 0; i < 20 && waits(); i++) await it.pass(MIN);
      if (!one.went && !one.isRefused && one.until === null && one.presses.some(({ isSure }) => isSure)) {
        const [id] = [...comments].find(([, its]) => its.word === word),
          its = { key: doc.key, list: kept(doc).list.filter((c) => c.id === id) },
          says = [side, other].map((panel) => panel?.view.inbox.answering.commentsFailed(its));
        if (!says.some(Boolean)) wrong.push(`${word} stayed behind, and nothing says why`);
      }
      return out.join(", ");
    },
    both: async () => {
      const part = it.some(pressable(/both-/));
      if (!part || !(await it.press(part))) return false;
      draftTill = {}; // It ends the draft.
      await looks();
      return show(part);
    },
    drafts: async () => {
      const address = it.some(["hq", ...Object.keys(sessions).filter((one) => one.startsWith("nav"))]),
        ms = it.some([3000, 20_000, 90_000]);
      draftTill[address] = it.now + ms;
      return `in ${address} for ${ms} ms`;
    },
    waits: async () => {
      const ms = it.some([100, 1000, 3000, 8000, 30_000]);
      await it.pass(ms);
      return `${ms} ms`;
    },
    renames: async () => {
      const k = it.some(host.state.terminals.filter(({ address }) => address.startsWith("nav"))),
        name = `nav-${it.now % 1000}`;
      host.state.terminals = host.state.terminals.map((one) => (one === k ? { ...one, name } : one));
      await it.pass(it.some([0, 20, 1500]));
      for (const doc of docs) if (doc.to.address === k.address) doc.to = { address: k.address, name };
      publishes();
      return `${k.address} is ${name}`;
    },
    // The session ends and another has its name, which Docs finds a moment later.
    replaces: async () => {
      const was = host.state.terminals.find(({ address }) => address.startsWith("nav")),
        address = `nav${Object.keys(chats).length}`;
      chats[address] = 1;
      host.state.terminals = [
        ...host.state.terminals.filter((k) => k !== was),
        (sessions[address] = session(address, { name: was.name, parent: "hq", created_ms: it.now })),
      ];
      excuseTo(was.address);
      replacedAt = it.now;
      await it.pass(it.some([0, 20, 1500]));
      for (const doc of docs) if (doc.to.address === was.address) doc.to = { address, name: was.name };
      publishes();
      return `${was.address} by ${address}`;
    },
    clears: async () => {
      const { address } = it.some(host.state.terminals);
      const now = ++chats[address],
        its = (more) => {
          if (chats[address] === now)
            host.state.terminals = host.state.terminals.map((k) => (k.address === address ? { ...k, ...more(k) } : k));
        };
      // The label of the one before stays until the new one says who it is, and for good where that's an agent that sets none.
      const isOther = address !== "hq" && it.chance(0.2),
        late = it.some([0, 400, 5000]);
      // Cleared, it's the same program. A new one takes a moment to write down its chat.
      if (isOther || it.chance(0.5)) {
        pids[address] = now;
        tellsAt[address] = it.now + it.some([0, 400, 5000]);
      }
      if (isOther) its(() => ({ program: { ...claude, key: "codex", name: "Codex" } }));
      else it.after(late, () => its((k) => ({ labels: { ...k.labels, "tc.session": `${address}-${now}` } })));
      excuseTo(address);
      await it.pass(it.some([0, 20, 300, 3000]));
      return `${address} has another ${isOther ? "agent" : `chat, and says so ${late} ms later`}`;
    },
    updates: async () => {
      cuts();
      await it.starts();
      await it.pass(it.some([20, 400, 3000]));
    },
    restarts: async () => {
      await it.pass(it.some([0, 700, 2500]));
      cuts();
      await it.starts({ restart: true });
      await it.pass(it.some([400, 3000]));
    },
  };
  host.afterShared = (key) => /answers$/.test(key) && stands();
  for (const doc of docs) adds(doc);
  await it.pass(2500);

  // No comment is ever gone, or marked as sent, but by you or by a message that has it.
  const amiss = () => {
    const out = [...wrong];
    // Home can show a Send for a moment after the Inbox began to send something else of that doc, and its card says that's why it didn't go.
    for (const { asks, why } of [side, other].flatMap((panel) => panel?.view.inbox.answering.fails() ?? []))
      if (why === "another answer was on its way")
        for (const { id } of asks)
          for (const press of asked.get(id)?.presses ?? []) if (press.isHomes) press.isSure = false;
    for (const [id, { doc, word }] of comments) {
      const c = kept(doc).list.find((one) => one.id === id);
      if (!c || !c.text.startsWith(`${word} `)) out.push(`${word} isn't on its doc any more`);
      else if (c.sent && !said.get(word).went) out.push(`${word} says it was sent, and it wasn't`);
    }
    return out;
  };
  return {
    does,
    often: {
      picks: 6,
      sends: 9,
      sendsAll: 4,
      comments: 6,
      opens: 3,
      waits: 4,
      drafts: 3,
      asksAgain: 4,
      both: 3,
      behind: 3,
    },
    kept: () => ({ shared: shared(), said: Object.fromEntries(said), asked: Object.fromEntries(asked) }),
    wrong: amiss,
    ends: async () => {
      calm = true;
      await it.pass(5 * MIN);
      const out = amiss();
      if (globalThis.tcDrawnOnly?.size) out.push("a Send that an update cut off never said so");
      for (const [word, one] of said)
        if (
          !one.went &&
          one.until === null &&
          !one.excused &&
          !one.isRefused &&
          one.presses.some(({ isSure }) => isSure)
        )
          out.push(`${word} was sent and never changed, and it didn't go`);
      // One in line behind an answer that a reload cut off, to a session that has ended since, comes back with it and says so.
      const back = [side, other]
        .flatMap((panel) => panel?.view.inbox.answering.fails() ?? [])
        .filter(({ why }) => why === "the sidebar reloaded before its turn came")
        .flatMap(({ asks }) => asks.map(({ id, picked }) => `${id}${picked}`));
      for (const [n, { presses, round }] of asked)
        for (const { letters, isSure, until } of presses)
          if (
            isSure &&
            !until &&
            !letters.some((letter) => refused.has(`${n}${letter} (round ${round})`) || back.includes(`${n}${letter}`))
          )
            out.push(`${n}${letters} was sent and never changed, and it didn't go`);
      for (const id of Object.keys(shared()["tc.side.answers"]?.out ?? {})) out.push(`${id} is still on its way`);
      if (process.env.SAYS) {
        const all = [...said.values()],
          soon = all.filter(({ until, presses }) => presses.some(({ at }) => at <= until && until - at < SEEN));
        console.log(
          `${got.length} messages, ${[...went.values()].length} answers and ${all.filter((one) => one.went).length} comments went, ${soon.length} changed right after their Send`,
        );
      }
      return out;
    },
  };
}
