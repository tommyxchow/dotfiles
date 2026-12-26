// Tests for record.mjs, with events.mjs and settle.mjs. Run: node --test plugins/tc/skills/hq/record.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { linesAsking } from "../../../../herdr-app/mods/tc-side/asks.js";
import { answersIn } from "../../../../herdr-app/shared/activity.js";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const SCRIPT = fileURLToPath(new URL("record.mjs", import.meta.url)),
  KILL = new URL("kill-after.fixture.mjs", import.meta.url).href;
const BOARD = ".local/state/hq/board.md",
  LIST = ".local/state/hq/notes/settled.md",
  EVENTS = ".local/state/hq/events",
  LOG = ".local/state/activity";

// ---- a made-up home at real size

const SCRIPTS = [
  "Ein Rahmen für die Übersicht",
  "看板の並び順",
  "Меню под заголовком",
  "قائمة جانبية",
  "Плитки 🧩 и 표",
];
const WHY = "since it stops the jump; drops the second row";
const lineFor = (n, doc) =>
  `- **${n}.** worker-${n}: ${SCRIPTS[n % 5]}, does it stay in place? a (pick) keep it still, ${WHY} / b leave it, as today / c take it out. See ~/docs/${doc}/plan.md`;
const boardOf = (questions) => [
  "# Board",
  "",
  "A rule he gave: `answers` go first.",
  "",
  "## Needs you",
  "",
  ...questions.map(([n, doc]) => lineFor(n, doc)),
  "- 3 pull requests wait for a look",
  "",
  "Last question this session: 460",
  "",
  "## Workers",
  "",
  ...Array.from(
    { length: 60 },
    (_, i) => `- agent-${i}: repo-${i >> 3}, do the ${i}th thing (ABC-${i}), opus high · ${i % 3 ? "worker" : "me"}`,
  ),
  "",
  "## Parked",
  "",
  ...Array.from({ length: 14 }, (_, i) => `- later ${i}: ${SCRIPTS[i % 5]}`),
];
const asking = (n) => [
  `## ${n}. ${SCRIPTS[n % 5]}, does it stay?`,
  "",
  `<!-- asked for ${n} -->`,
  "One line on it.",
  "",
  `![The three of ${n}](${n}.png)`,
  "",
  "- **a. Keep it still.** Recommended: it stops the jump.",
  "- **b. Leave it.** As today.",
  "- **c. Take it out.** Nothing is there then.",
  "",
];
const docOf = (name, numbers) => {
  const lines = [
    `# The doc of ${name}`,
    "",
    `Verdict: needs you: ${numbers.join(" and ")}`,
    "",
    "**Why you have this:** you asked for it.",
    "",
    ...numbers.flatMap(asking),
    "## Where it stands",
    "",
    "Built, with a [link](https://example.com).",
    "",
    "<!-- a comment",
    "## 999. Not a heading",
    "-->",
    "",
    "## Details",
    "",
    "```",
    "## 998. Code, not a heading",
    "```",
    "",
    "### Settled",
    "",
    "- **12b** (12/1, 9:05am) An older one. Blue, as it was.",
    "",
    "### Checks",
    "",
  ];
  while (lines.length < 400) lines.push(`Line ${lines.length} of ${name}, ${SCRIPTS[lines.length % 5]}.`);
  return lines;
};
const ASK = (at, questions) => ({
  id: "ask-12",
  at,
  asked: at,
  ask: "needs-you",
  title: "Can the nav stay still?",
  more: "Pick one",
  questions,
});

// `docs` is the numbers each doc asks, by the doc's name.
function homeWith(docs, { end = "\n", requests = [] } = {}) {
  const home = tempFolder("record-"),
    put = (name, lines) => {
      mkdirSync(dirname(join(home, name)), { recursive: true });
      writeFileSync(join(home, name), lines.join(end) + end);
    };
  const questions = Object.entries(docs).flatMap(([doc, numbers]) => numbers.map((n) => [n, doc]));
  put(BOARD, boardOf(questions));
  for (const [name, numbers] of Object.entries(docs)) put(`docs/${name}/plan.md`, docOf(name, numbers));
  put(LIST, [
    "# Settled",
    "",
    ...Array.from({ length: 120 }, (_, i) => `- **${i + 1}a** (12/1, 9:05am) An older one.`),
  ]);
  const ago = new Date(Date.now() - 60_000),
    day = `${ago.getFullYear()}-${String(ago.getMonth() + 1).padStart(2, "0")}-${String(ago.getDate()).padStart(2, "0")}`;
  put(
    `${LOG}/${day}.jsonl`,
    requests.map((numbers) => JSON.stringify(ASK(ago.toISOString(), numbers))),
  );
  return home;
}
const read = (home, name) => readFileSync(join(home, name), "utf8");
const plan = (home, name) => read(home, `docs/${name}/plan.md`);
const logged = (home) =>
  answersIn(
    readdirSync(join(home, LOG))
      .filter((name) => name.endsWith(".jsonl"))
      .sort()
      .map((name) => read(home, `${LOG}/${name}`)),
  );

// The events still to finish.
function openIn(home) {
  const lines = readdirSync(join(home, EVENTS)).flatMap((name) => read(home, `${EVENTS}/${name}`).split("\n")),
    [events, done] = [/"event":/, /^\{"done":.*"whole":true/].map((what) =>
      lines.filter((line) => what.test(line) && line.endsWith("}")).map((line) => JSON.parse(line)),
    );
  return events.filter(({ id }) => !done.some((one) => one.done === id));
}

// Runs the command, as many at once as this computer has cores.
let free = Math.max(2, Math.min(8, availableParallelism()));
const waiting = [];
async function record(home, args, { input = "", env = {}, kill, half } = {}) {
  while (!free) await new Promise((go) => waiting.push(go));
  free--;
  try {
    return await new Promise((done) => {
      const with_ = kill || env.KILL_SAYS ? ["--import", KILL] : [],
        its = spawn(process.execPath, [...with_, SCRIPT, ...args], {
          env: {
            ...process.env,
            HOME: home,
            USERPROFILE: home,
            HERDR_APP_HOME: join(home, ".config/herdr-app"),
            HC_TERMINAL_ID: "",
            HC_SESSION: "",
            MSYSTEM: "",
            ...(kill && { KILL_AFTER: String(kill) }),
            ...(half && { KILL_HALF: "1" }),
            ...env,
          },
        });
      let out = "",
        err = "";
      its.stdout.on("data", (words) => (out += words));
      its.stderr.on("data", (words) => (err += words));
      its.on("close", (status, signal) =>
        done({ status, killed: signal === "SIGKILL" || (kill && status !== 0 && !err), out, err }),
      );
      its.stdin.on("error", () => {});
      its.stdin.end(input);
    });
  } finally {
    free++;
    waiting.shift()?.();
  }
}

// ---- one answer

const TIME = /\(\d+\/\d+, \d+:\d\d[ap]m\)/g,
  untimed = (text) => text.replace(TIME, "(then)");
// Everything an answer changes, with the time taken out.
const stateOf = (home, docs) => ({
  board: read(home, BOARD),
  list: untimed(read(home, LIST)),
  docs: docs.map((name) => untimed(plan(home, name))),
  log: logged(home).map(({ id, pick, note, says }) => ({ id, pick, note, says })),
});

test("one answer is taken off the board, listed, settled in its doc, logged, and its request on Home goes on", async () => {
  for (const end of ["\n", "\r\n"]) {
    const home = homeWith({ one: [446, 447], two: [448] }, { end, requests: [["446"]] }),
      was = { board: read(home, BOARD), list: read(home, LIST), doc: plan(home, "one"), other: plan(home, "two") },
      { out, status } = await record(home, ["answer", "446a", "--note", "yes,\nbut slower"]);
    assert.equal(status, 0);
    assert.equal(
      out,
      `Recorded 446a, "${SCRIPTS[1]}, does it stay in place?": keep it still, ${WHY}. It's off the board, in settled.md and in ~/docs/one/plan.md. Request 12 on Home goes on. Left: ~/docs/one/plan.md: trim 446's section; its verdict still says "needs you: 446 and 447"; tell worker-446 unless it has the answer.\n`,
    );
    const line = `- **446a** (then) worker-446: ${SCRIPTS[1]}, does it stay in place? Keep it still, ${WHY}. Own words: "yes, but slower"`;
    assert.equal(read(home, BOARD), was.board.replace(`${lineFor(446, "one")}${end}`, ""));
    assert.equal(untimed(read(home, LIST)), untimed(was.list) + line + end);
    const heading = asking(446)[0] + end + end,
      settled = `**Settled:** 446a (then). Keep it still, ${WHY}. Own words: "yes, but slower"`;
    assert.equal(
      untimed(plan(home, "one")),
      untimed(was.doc).replace(heading, () => heading + settled + end + end),
    );
    assert.equal(plan(home, "two"), was.other);
    const [{ id, pick, note, marked }, ...more] = logged(home);
    assert.deepEqual(
      [{ id, pick, note, marked }, more],
      [{ id: "446", pick: "a", note: "yes,\nbut slower", marked: true }, []],
    );
    // One that's asked alone takes the verdict with it.
    assert.match(
      (await record(home, ["answer", "448c"])).out,
      /Left: ~\/docs\/two\/plan\.md: trim 448's section; tell/,
    );
    assert.match(plan(home, "two"), /^Verdict: good, nothing for you: 448 is answered\r?$/m);
  }
});

test("killed after any one of its writes, the next run or the next wait finishes it, once", async () => {
  const docs = { one: [446, 447], two: [448] },
    make = () => homeWith(docs, { requests: [["446"]] }),
    whole = make(),
    counts = join(whole, "count");
  await record(whole, ["answer", "446a", "--note", "yes"], { env: { KILL_SAYS: counts } });
  const should = stateOf(whole, ["one", "two"]),
    writes = readFileSync(counts, "utf8").split(" ");
  assert.ok(writes.length > 10, writes.join());
  await Promise.all(
    writes.flatMap((name, i) =>
      (name.includes("File") ? [false, true] : [false]).flatMap((half) =>
        ["again", "finish"].map(async (then) => {
          const kill = i + 1,
            home = make(),
            { killed } = await record(home, ["answer", "446a", "--note", "yes"], { kill, half }),
            said = `cut at ${kill}${half ? ", half written" : ""}, then ${then}`;
          assert.ok(killed, said);
          const isDown =
            existsSync(join(home, EVENTS)) &&
            readdirSync(join(home, EVENTS)).some((name) =>
              /"event":"answer".*\}\n/.test(read(home, `${EVENTS}/${name}`)),
            );
          const { status, err } = await record(
            home,
            then === "again" ? ["answer", "446a", "--note", "yes"] : ["finish"],
          );
          assert.deepEqual([status, err], [0, ""], said);
          // Cut off before it was written down, nothing had changed yet.
          if (then === "finish" && !isDown)
            assert.deepEqual(stateOf(home, ["one", "two"]), stateOf(make(), ["one", "two"]), said);
          else assert.deepEqual(stateOf(home, ["one", "two"]), should, said);
          const left = readdirSync(home, { recursive: true }).filter((name) => name.endsWith(".recording"));
          assert.deepEqual(left, [], said);
          if (then === "again" || isDown) assert.equal(openIn(home).length, 0, said);
        }),
      ),
    ),
  );
});

// The same numbers each time, so a failure can be run again.
function dice(seed) {
  let at = seed;
  return (n) => {
    at = (Math.imul(at, 1664525) + 1013904223) >>> 0;
    return Math.floor((at / 2 ** 32) * n);
  };
}

test("many answers in any order, two at once, and cut off anywhere, are each there once with the last one standing", async () => {
  const DOCS = { one: [441, 442, 443], two: [444, 445], three: [446], four: [447, 448, 449, 450] },
    numbers = Object.values(DOCS).flat(),
    names = Object.keys(DOCS);
  await Promise.all(
    Array.from({ length: 10 }, async (_, seed) => {
      const roll = dice(seed + 1),
        home = homeWith(DOCS, { end: seed % 2 ? "\r\n" : "\n", requests: [["446"]] }),
        before = { board: read(home, BOARD), docs: names.map((name) => plan(home, name)) },
        order = numbers
          .map((n) => [roll(1000), n])
          .sort((a, b) => a[0] - b[0])
          .map(([, n]) => n),
        stands = new Map(),
        given = [];
      // A pair is of two questions, so either may be first.
      const give = async (n) => {
        const pick = "abc"[roll(3)],
          words = roll(2) ? `eigene Wörter ${n}${pick}, 自分の言葉` : "",
          args = ["answer", `${n}${pick}`, ...(words ? ["--note", words] : [])];
        if (stands.get(n)?.pick === pick) return;
        const kill = roll(3) ? 1 + roll(32) : 0;
        stands.set(n, { pick, words });
        given.push(`${n}${pick}`);
        const { killed } = await record(home, args, { kill, half: roll(2) === 1 });
        if (killed) await record(home, args);
      };
      for (let i = 0; i < order.length; i += 2) {
        await Promise.all(order.slice(i, i + 2).map(give));
        if (!roll(3)) await Promise.all([give(order[roll(i + 1)]), record(home, ["finish"])]);
      }
      await record(home, ["finish"]);

      const said = `seed ${seed}`,
        list = read(home, LIST),
        lineOf = (text, n) =>
          text.split(/\r?\n/).filter((line) => line.startsWith(`- **${n}`) && !line.includes("older one"));
      assert.deepEqual(
        linesAsking(read(home, BOARD)).filter(({ ask }) => ask),
        [],
        said,
      );
      assert.deepEqual(
        read(home, BOARD).split("\n"),
        before.board.split("\n").filter((line) => !/^- \*\*\d/.test(line)),
        said,
      );
      for (const [at, name] of names.entries()) {
        const text = plan(home, name);
        assert.equal(/^Verdict: good/m.test(text), DOCS[name].length === 1, said);
        // Every line that was there still is, in its order.
        const kept = (all) => all.split("\n").filter((line) => line.trim() && !/^(?:Verdict|\*\*Settled)/.test(line));
        assert.deepEqual(kept(text), kept(before.docs[at]), said);
        assert.equal(text.includes("\r\n"), seed % 2 === 1);
        assert.equal(/(?<!\r)\n/.test(text), seed % 2 === 0, `${said}: one kind of line end`);
      }
      for (const [n, { pick, words }] of stands) {
        const [line, ...more] = lineOf(list, n);
        assert.deepEqual(more, [], said);
        assert.match(line, new RegExp(`^- \\*\\*${n}${pick}\\*\\* `), said);
        assert.equal(line.includes(`Own words: "${words}"`), Boolean(words), said);
        const text = plan(
          home,
          names.find((name) => DOCS[name].includes(n)),
        );
        assert.deepEqual(
          text.match(/^\*\*Settled:\*\* \d+[a-z]/gm).filter((one) => one.includes(` ${n}`)),
          [`**Settled:** ${n}${pick}`],
          said,
        );
      }
      assert.deepEqual(
        logged(home)
          .map(({ id, pick }) => id + pick)
          .sort(),
        given.sort(),
        said,
      );
    }),
  );
});

test("one it can't finish stays for the next run, and is said until then", async () => {
  // A folder where the list should be, as a stand-in for a file that can't be written now.
  const home = homeWith({ one: [446] }),
    list = join(home, LIST);
  renameSync(list, `${list}.was`);
  mkdirSync(list);
  assert.match(
    (await record(home, ["answer", "446a"])).out,
    /It's off the board and in ~\/docs\/one\/plan\.md\. Left: .*; the list isn't written yet \(.+\), and the next run or wait tries again/,
  );
  // Told again meanwhile, it's the same one.
  await record(home, ["answer", "446a"]);
  assert.equal(openIn(home).length, 1);
  // A newer answer meanwhile takes its place, and the older one never comes back over it.
  await record(home, ["answer", "446b"]);
  rmSync(list, { recursive: true });
  renameSync(`${list}.was`, list);
  assert.match((await record(home, ["finish"])).out, /^Recorded 446b in place of 446a/);
  assert.deepEqual(read(home, LIST).match(/\*\*446[a-z]\*\*/g), ["**446b**"]);
  assert.deepEqual(plan(home, "one").match(/Settled:\*\* 446[a-z]/g), ["Settled:** 446b"]);
  assert.deepEqual(
    logged(home).map(({ pick }) => pick),
    ["a", "b"],
  );
  assert.equal((await record(home, ["finish"])).out, "");
});

// ---- the same answer, and the same question

const withLine = (home, line) =>
  writeFileSync(join(home, BOARD), read(home, BOARD).replace("## Needs you\n", `## Needs you\n\n${line}\n`));
const listed = (home, n) =>
  read(home, LIST)
    .split("\n")
    .filter((line) => new RegExp(`^- \\*\\*${n}[a-z]?\\*\\*`).test(line) && !line.includes("older one"));

test("a shorter answer that's part of the one before is an answer of its own", async () => {
  const home = homeWith({ one: [446] });
  withLine(home, "- **470.** nav: may I ship it to main?");
  await record(home, ["answer", "470", "--note", "Do not ship it"]);
  assert.match(
    (await record(home, ["answer", "470", "--note", "ship it"])).out,
    /^Recorded 470 in place of 470, .*: ship it\./,
  );
  assert.deepEqual(listed(home, 470).length, 1);
  assert.match(listed(home, 470)[0], /Own words: "ship it"$/);
  assert.deepEqual(
    logged(home).map(({ note }) => note),
    ["Do not ship it", "ship it"],
  );
  // What's in the log alone, from the person, is another answer the same way.
  const other = homeWith({ one: [446] }),
    [day] = readdirSync(join(other, LOG)),
    own = { id: "470", key: "k", title: "May I ship it to main?", note: "do not ship it", who: "nav" };
  withLine(other, "- **470.** nav: may I ship it to main?");
  writeFileSync(
    join(other, LOG, day),
    `${JSON.stringify({ id: "x", at: new Date(Date.now() - 1000).toISOString(), kind: "decided", title: "470", answers: [own] })}\n`,
  );
  await record(other, ["answer", "470", "--note", "ship it"]);
  assert.match(listed(other, 470)[0], /Own words: "ship it"$/);
  assert.equal(logged(other).at(-1).note, "ship it");
});

const NEW =
  "## 446. Which name goes on the invoice?\n\nIts own paragraph.\n\n- **a. Mine.** It's short.\n- **b. The firm's.** It's right.\n\n";
const reask = (home) =>
  writeFileSync(
    join(home, "docs/one/plan.md"),
    plan(home, "one").replace("## Where it stands\n", `${NEW}## Where it stands\n`),
  );
test("another question that took the number keeps its place, its words and no old answer", async () => {
  const home = homeWith({ one: [446] });
  await record(home, ["answer", "446a"]);
  reask(home);
  const was = [plan(home, "one"), read(home, LIST)],
    { out, status } = await record(home, ["answer", "446b"]);
  assert.deepEqual(
    [out, status],
    [
      "Nothing changed for 446b: ~/docs/one/plan.md asks another question numbered 446 now, and the board has no line for it.\n",
      1,
    ],
  );
  assert.deepEqual([plan(home, "one"), read(home, LIST)], was);
});
test("a late run does only what was left, so what's asked again since stays", async () => {
  for (const again of [
    (home) => reask(home),
    // The same words count as asked anew once the first answer had gone in there.
    (home) => writeFileSync(join(home, "docs/one/plan.md"), docOf("one", [446]).join("\n")),
  ]) {
    const home = homeWith({ one: [446] }),
      list = join(home, LIST),
      board = read(home, BOARD);
    renameSync(list, `${list}.was`);
    mkdirSync(list);
    await record(home, ["answer", "446a"]);
    again(home);
    writeFileSync(join(home, BOARD), board);
    rmSync(list, { recursive: true });
    renameSync(`${list}.was`, list);
    const was = plan(home, "one");
    await record(home, ["finish"]);
    assert.deepEqual([plan(home, "one"), read(home, BOARD)], [was, board]);
    assert.equal(listed(home, 446).length, 1);
    assert.equal(openIn(home).length, 0);
  }
});

test("another time zone, or a reworded question in the same minute, neither doubles nor hides an answer", async () => {
  const home = homeWith({ one: [446] });
  await record(home, ["answer", "446a"], { env: { TZ: "Pacific/Kiritimati" } });
  await record(home, ["answer", "446a"], { env: { TZ: "Pacific/Pago_Pago" } });
  assert.equal(logged(home).length, 1);
  await record(home, ["answer", "446b"], { env: { TZ: "Pacific/Pago_Pago" } });
  assert.equal(listed(home, 446).length, 1);
  assert.deepEqual(plan(home, "one").match(/Settled:\*\* 446[a-z]/g), ["Settled:** 446b"]);

  const one = homeWith({ one: [447] });
  for (const [words, note] of [
    ["which font?", "x"],
    ["which size on phones?", "phones too"],
  ]) {
    withLine(one, `- **480.** nav: ${words} a (pick) the first, it's here / b the second`);
    await record(one, ["answer", "480a", "--note", note]);
  }
  assert.equal(listed(one, 480).length, 2);
  assert.match(listed(one, 480)[1], /Which size on phones\? .* Own words: "phones too"$/);
});

test("the log ends on the answer that stands, also when it couldn't be written for a while", async () => {
  const home = homeWith({ one: [446] }),
    [day] = readdirSync(join(home, LOG)),
    file = join(home, LOG, day);
  await record(home, ["answer", "446a"]);
  renameSync(file, `${file}.was`);
  const now = new Date(),
    today = join(
      home,
      LOG,
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.jsonl`,
    );
  if (existsSync(today)) renameSync(today, `${today}.was`);
  mkdirSync(today);
  // A copy of what was there, which can be read, while today's can't be added to.
  const copy = join(home, LOG, "2026-01-01.jsonl"),
    from = existsSync(`${today}.was`) ? `${today}.was` : `${file}.was`;
  writeFileSync(copy, readFileSync(from));
  await record(home, ["answer", "446b"]);
  await record(home, ["answer", "446a"]);
  rmSync(copy);
  rmSync(today, { recursive: true });
  renameSync(from, today);
  await record(home, ["finish"]);
  assert.deepEqual(
    logged(home).map(({ pick }) => pick),
    ["a", "b", "a"],
  );
  assert.match(listed(home, 446)[0], /^- \*\*446a/);
});

test("lines set in under a question are said and kept, and a plain number is no question", async () => {
  const home = homeWith({ one: [446] }),
    under = "  - he said at lunch: only if the logo stays";
  writeFileSync(join(home, BOARD), read(home, BOARD).replace(lineFor(446, "one"), `${lineFor(446, "one")}\n${under}`));
  assert.match(
    (await record(home, ["answer", "446a"])).out,
    /these words were under its line: "- he said at lunch: only if the logo stays"; tell/,
  );
  assert.match(read(home, `${EVENTS}/${readdirSync(join(home, EVENTS))[0]}`), /at lunch/);
  withLine(
    home,
    "- **3.** nav: which font? a (pick) Inter, it's here / b Geist\n- 12/22 retro doc\n- 14 pull requests wait",
  );
  assert.match((await record(home, ["answer", "14", "--note", "yes"])).out, /no line under Needs you is numbered 14/);
  assert.match((await record(home, ["answer", "3a"])).out, /^Recorded 3a/);
  assert.match(read(home, BOARD), /- 12\/22 retro doc\n- 14 pull requests wait\n/);
});

test("a letter only Herdr's older list has isn't one, and a note that's empty or opens with a dash isn't lost", async () => {
  const home = homeWith({ one: [446] }),
    path = join(home, "docs/one/plan.md").replaceAll("\\", "/"),
    options = ["a", "b", "c", "d"].map((letter) => ({ letter, label: `Choice ${letter}` }));
  mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
  writeFileSync(
    join(home, ".config/herdr-app/shared.json"),
    JSON.stringify({
      "tc.docs.questions": [{ path, key: "x", needs: true, questions: [{ id: "446", key: "k", title: "T", options }] }],
    }),
  );
  assert.match((await record(home, ["answer", "446d"])).out, /446 has no choice d, only a, b, c/);
  const empty = await record(home, ["answer", "446a", "--note", "-"]);
  assert.deepEqual([empty.err, empty.status], ["record: the note has no words\n", 1]);
  assert.ok(read(home, BOARD).includes("**446.**"));
  await record(home, ["answer", "446a", "--note", "- first, then the rest"]);
  assert.match(listed(home, 446)[0], /Own words: "- first, then the rest"$/);
});

test("the same letter for a question asked since is its own answer, also while the one before is stuck", async () => {
  const home = homeWith({ one: [446] }),
    list = join(home, LIST);
  renameSync(list, `${list}.was`);
  mkdirSync(list);
  await record(home, ["answer", "446a"]);
  withLine(home, "- **446.** nav: whose name goes on the invoice? a (pick) mine, it's short / b the firm's");
  assert.match((await record(home, ["answer", "446a"])).out, /Recorded 446a, "Whose name goes on the invoice\?"/);
  assert.ok(!read(home, BOARD).includes("**446.**"));
  // Asked in the same words again, it's answered again too.
  withLine(home, "- **446.** nav: whose name goes on the invoice? a (pick) mine, it's short / b the firm's");
  await record(home, ["answer", "446a"]);
  assert.ok(!read(home, BOARD).includes("**446.**"));
  rmSync(list, { recursive: true });
  renameSync(`${list}.was`, list);
  await record(home, ["finish"]);
  assert.equal(listed(home, 446).length, 2);
});

test("a question put back on the board changes its answer in the doc that settled it", async () => {
  const home = homeWith({ one: [446] }),
    board = read(home, BOARD);
  await record(home, ["answer", "446a"]);
  writeFileSync(join(home, BOARD), board);
  const { out } = await record(home, ["answer", "446b"]);
  assert.match(out, /^Recorded 446b in place of 446a, .* and in ~\/docs\/one\/plan\.md\./);
  assert.deepEqual(plan(home, "one").match(/Settled:\*\* 446[a-z]/g), ["Settled:** 446b"]);
  assert.equal(listed(home, 446).length, 1);
});

test("a changed answer isn't taken for an older question's that's stuck", async () => {
  const home = homeWith({ one: [446] }),
    doc = join(home, "docs/one/plan.md");
  renameSync(doc, `${doc}.was`);
  mkdirSync(doc);
  await record(home, ["answer", "446a"]);
  const invoice =
    "- **446.** nav: whose name goes on the invoice? a (pick) mine, it's short / b the firm's, it's right";
  withLine(home, invoice);
  await record(home, ["answer", "446b"]);
  assert.match(
    (await record(home, ["answer", "446a"])).out,
    /Recorded 446a in place of 446b, "Whose name goes on the invoice\?"/,
  );
  assert.deepEqual(
    logged(home).map(({ pick }) => pick),
    ["a", "b", "a"],
  );
  assert.match(listed(home, 446).at(-1), /^- \*\*446a.*invoice/);
});

test("a question that's back after another had its number replaces its own answer, and an older doc of it is said", async () => {
  const home = homeWith({ one: [446], two: [447] }),
    board = read(home, BOARD);
  await record(home, ["answer", "446a"]);
  withLine(home, "- **446.** nav: whose name goes on the invoice? a (pick) mine, it's short / b the firm's");
  await record(home, ["answer", "446b"]);
  writeFileSync(join(home, BOARD), board);
  await record(home, ["answer", "446b"]);
  assert.deepEqual(
    listed(home, 446).map((line) => /446[a-z]/.exec(line)[0]),
    ["446b", "446b"],
  );
  assert.deepEqual(plan(home, "one").match(/Settled:\*\* 446[a-z]/g), ["Settled:** 446b"]);
  // Back once more, and now its line names another doc.
  writeFileSync(join(home, "docs/two/plan.md"), docOf("two", [446]).join("\n"));
  writeFileSync(join(home, BOARD), board.replace(lineFor(446, "one"), lineFor(446, "two")));
  assert.match((await record(home, ["answer", "446c"])).out, /~\/docs\/one\/plan\.md still has 446b/);
});

test("the log ends on the last answer after a flight west", async () => {
  const home = homeWith({ one: [446] });
  await record(home, ["answer", "446a"], { env: { TZ: "Pacific/Kiritimati" } });
  await record(home, ["answer", "446b"], { env: { TZ: "Pacific/Pago_Pago" } });
  await record(home, ["answer", "446a"], { env: { TZ: "Pacific/Pago_Pago" } });
  assert.deepEqual(
    logged(home).map(({ pick }) => pick),
    ["a", "b", "a"],
  );
});

test("words set in under a question after it was answered are written down before its line goes", async () => {
  const home = homeWith({ one: [446] }),
    board = join(home, BOARD),
    was = read(home, BOARD);
  // Cut off right after it's written down.
  for (let kill = 1; kill < 30 && !(existsSync(join(home, EVENTS)) && openIn(home).length); kill++)
    await record(home, ["answer", "446a"], { kill });
  writeFileSync(board, was.replace(lineFor(446, "one"), `${lineFor(446, "one")}\n  - only if it's free`));
  assert.match((await record(home, ["finish"])).out, /these words were under its line: "- only if it's free"/);
  assert.match(read(home, `${EVENTS}/${readdirSync(join(home, EVENTS))[0]}`), /only if it's free/);
  assert.ok(!read(home, BOARD).includes("only if it's free"));
});

// ---- what isn't an answer

test("a note with no letter leaves the question open, and what isn't sure changes nothing", async () => {
  const home = homeWith({ one: [446] }),
    was = stateOf(home, ["one"]),
    back = await record(home, ["answer", "446", "--note", "-"], { input: 'show me "both"\nin blue\n' });
  assert.equal(
    back.out,
    "446 stays open: sent back with a note, no pick. The note is in the log. Left: give worker-446 the note and keep the line until it asks again.\n",
  );
  const { log, ...now } = stateOf(home, ["one"]);
  assert.deepEqual({ ...now, log: [] }, was);
  assert.deepEqual([log.length, logged(home)[0].back, log[0].note], [1, true, 'show me "both"\nin blue']);
  for (const [args, why] of [
    [["446d"], "446 has no choice d, only a, b, c"],
    [["999a"], "no line under Needs you is numbered 999, and nothing was answered under it lately"],
    [["446"], "446 needs a letter, or the words of the answer in --note"],
    [["nav"], `"nav" isn't a question's number and a letter, like 446a`],
  ]) {
    const { out, status } = await record(home, ["answer", ...args]);
    assert.deepEqual([out, status], [`Nothing changed for ${args[0]}: ${why}.\n`, 1]);
  }
  assert.deepEqual(stateOf(home, ["one"]), { ...was, log });
});

test("an answer in words alone is one where the question has no choices", async () => {
  const home = homeWith({ one: [446] }),
    file = join(home, BOARD);
  writeFileSync(
    file,
    read(home, BOARD).replace(
      "## Needs you\n",
      "## Needs you\n\n- **470.** worker-3: what do you call the new page?\n",
    ),
  );
  const { out } = await record(home, ["answer", "470", "--note", "The hub"]);
  assert.match(
    out,
    /^Recorded 470, "What do you call the new page\?": The hub\. It's off the board and in settled\.md\./,
  );
  assert.ok(!read(home, BOARD).includes("470"));
  assert.match(
    read(home, LIST),
    /^- \*\*470\*\* \(.+\) worker-3: What do you call the new page\? Own words: "The hub"$/m,
  );
});

test("a note doesn't close a question whose choices can't be read", async () => {
  const home = homeWith({ one: [446] }),
    unread = "- **470.** nav: which font? a, pick Inter or b Geist (pick)";
  withLine(home, unread);
  assert.match((await record(home, ["answer", "470", "--note", "show me b bigger first"])).out, /^470 stays open/);
  assert.ok(read(home, BOARD).includes(unread));
  assert.match(
    (await record(home, ["answer", "470b"])).out,
    /the choices of 470 can't be read, so write them on its line/,
  );
  writeFileSync(
    join(home, "docs/three.md"),
    "# Three\n\nVerdict: needs you: 471\n\n## 471. Which?\n\n- **a) This.** One.\n- **b (or so) That.** Two.\n",
  );
  withLine(home, "- **471.** nav: which of the two? See ~/docs/three.md");
  assert.match((await record(home, ["answer", "471", "--note", "bigger first"])).out, /^471 stays open/);
});

test("a doc that can't be read, or that doesn't ask it, is left alone and said", async () => {
  const home = homeWith({ one: [446], two: [447], three: [448] });
  const bytes = Buffer.concat([readFileSync(join(home, "docs/one/plan.md")), Buffer.from([0xff, 0xfe, 10])]);
  writeFileSync(join(home, "docs/one/plan.md"), bytes);
  assert.match(
    (await record(home, ["answer", "446a"])).out,
    /It's off the board and in settled\.md\. Left: ~\/docs\/one\/plan\.md: it isn't written in UTF-8, so settle 446 there by hand; tell/,
  );
  assert.ok(readFileSync(join(home, "docs/one/plan.md")).equals(bytes));
  writeFileSync(join(home, "docs/two/plan.md"), "# Two\n\nVerdict: needs you: pick one\n\n## Which one?\n");
  assert.match(
    (await record(home, ["answer", "447a"])).out,
    /Left: ~\/docs\/two\/plan\.md has no choices under 447 that Docs can read, so settle 447 there by hand; tell/,
  );
  assert.equal(plan(home, "two"), "# Two\n\nVerdict: needs you: pick one\n\n## Which one?\n");
  // One whose own session has settled it already leaves nothing to do.
  writeFileSync(join(home, "docs/three/plan.md"), "# Three\n\nVerdict: good, nothing for you\n");
  assert.match(
    (await record(home, ["answer", "448a"])).out,
    /in settled\.md\. Left: tell worker-448 unless it has the answer\./,
  );
});

test("what he typed or sent himself isn't logged again, and his words with it are kept", async () => {
  const home = homeWith({ one: [446] }),
    [day] = readdirSync(join(home, LOG)),
    own = {
      id: "446",
      key: "k",
      title: `${SCRIPTS[1]}, does it stay in place?`,
      pick: "b",
      says: "leave it",
      note: "for now",
      doc: "",
      who: "worker-446",
    };
  writeFileSync(
    join(home, LOG, day),
    `${JSON.stringify({ id: "x", at: new Date(Date.now() - 1000).toISOString(), kind: "decided", title: "446b", answers: [own] })}\n`,
  );
  await record(home, ["answer", "446b"]);
  assert.equal(logged(home).length, 1);
  assert.match(plan(home, "one"), /^\*\*Settled:\*\* 446b .* Leave it, as today\. Own words: "for now"$/m);
});

// ---- a line of the board

test("one worker's line is replaced, added or dropped, and never a guess", async () => {
  for (const end of ["\n", "\r\n"]) {
    const home = homeWith({ one: [446] }, { end }),
      line = (n) =>
        `- agent-${n}: repo-${n >> 3}, do the ${n}th thing (ABC-${n}), opus high · ${n % 3 ? "worker" : "me"}`;
    let was = read(home, BOARD);
    const now = async (args, out, from, to, how = {}) => {
      const said = await record(home, args, how);
      assert.deepEqual([said.out, said.err, said.status], [out, "", 0]);
      assert.equal(read(home, BOARD), was.replace(from, to));
      was = read(home, BOARD);
    };
    await now(
      ["replace", "agent-7", "repo-0, wait for CI · CI"],
      "Replaced the line of agent-7.\n",
      line(7),
      "- agent-7: repo-0, wait for CI · CI",
    );
    await now(
      ["replace", "agent-7", "- agent-7b: repo-0, the rest · worker"],
      "Replaced the line of agent-7.\n",
      "- agent-7: repo-0, wait for CI · CI",
      "- agent-7b: repo-0, the rest · worker",
    );
    await now(["drop", "agent-9"], "Dropped the line of agent-9.\n", line(9) + end, "");
    await now(
      ["add", "new-one", "-"],
      "Added the line of new-one.\n",
      line(23) + end,
      `${line(23)}${end}- new-one: repo-2, "quoted" $HOME · worker${end}`,
      { input: 'repo-2, "quoted" $HOME · worker\n' },
    );
    const long = `repo-2, ${"long ".repeat(60)}· worker`;
    await now(
      ["replace", "new-one", long],
      `Replaced the line of new-one. It's ${long.length + 11} characters, and a line is easier to read under 250.\n`,
      'repo-2, "quoted" $HOME · worker',
      () => long,
    );
    for (const [args, why] of [
      [["replace", "agent-99", "x"], "no line under Workers is for agent-99"],
      [["drop", "agent"], "no line under Workers is for agent"],
      [["add", "agent-3", "x"], "agent-3 has a line already, so use replace"],
      [["replace", "agent-3", "- agent-4: x, y"], "agent-4 has a line already"],
      [["replace", "agent-3", "one\ntwo"], "a worker's line is one line of words"],
    ]) {
      const said = await record(home, args);
      assert.deepEqual([said.err, said.status], [`record: ${why}\n`, 1]);
    }
    assert.equal(read(home, BOARD), was);
    writeFileSync(join(home, BOARD), was.replace(line(4), `${line(4)}${end}${line(4)}`));
    assert.match(
      (await record(home, ["drop", "agent-4"])).err,
      /2 lines under Workers are for agent-4, so nothing changed/,
    );
  }
});
