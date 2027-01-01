import assert from "node:assert/strict";
import { open, read, test, TRIP } from "./phone-picks.fixture.mjs";

// Two copies of the page as two devices that share one record, in frames of a third that has none. Each has its own way of
// saving, and hears of changes a little later. What hangs can land after the page that sent it is gone.
const DEVICES = `if (window.top === window) {
  window.claude = { use: async () => null };
  let kept = null, telling = 0;
  // A page can't know of a save it hasn't been told of, so what it says is looked at once nothing is on its way to it.
  window.told = async () => { while (telling) await rest(1); };
  window.devices = [0, 1].map(() => ({ mode: "lands", stuck: [], after: [], hear: () => {}, late: 1, skew: 0 }));
  window.saves = 0; window.lastWord = -1; window.taps = {};
  window.kept = () => kept;
  window.rest = (ms) => new Promise((done) => setTimeout(done, ms));
  window.put = (value) => { kept = JSON.parse(value); for (const d of devices) { const to = d.hear, now = kept; telling++; setTimeout(() => { telling--; to(now); }, 1); } };
  // Once its page has heard the record, and once neither has saved for a while. Two that keep writing over each other never get there.
  window.opened = async (at) => { while (!devices[at].heard) await rest(5); await rest(20); };
  window.quiet = async () => { for (let n = 0, was; was !== (was = saves + JSON.stringify(kept)); n++) { if (n > 60) throw new Error("they never stop saving"); await rest(60); } };
  window.boot = (at, handed) => { const d = devices[at]; d.handed = handed; d.hear = () => {}; d.heard = false; document.getElementById("device" + at)?.remove();
    const f = Object.assign(document.createElement("iframe"), { id: "device" + at, srcdoc: "<!DOCTYPE html>" + document.documentElement.outerHTML.replace(/<iframe[^]*?<\\/iframe>/g, "") }); document.body.append(f); };
} else {
  const d = parent.devices[Number(frameElement.id.at(-1))], wait = window.setTimeout.bind(window);
  // The page's 10 seconds is 20 ms here, and its shorter waits 2.
  window.setTimeout = (run, ms, ...more) => wait(run, ms === 10000 ? 20 : ms >= 300 ? 2 : ms, ...more);
  // Each device has a clock of its own, and an update in place hands over what the page had.
  const clock = Date.now.bind(Date); Date.now = () => clock() + d.skew;
  // Whether a device has said that answers changed elsewhere, and when.
  new MutationObserver(() => { if (document.getElementById("said")?.textContent.includes("another device")) parent.lastWord = parent.performance.now(); }).observe(document, { childList: true, subtree: true, characterData: true });
  window.claude = { hot: { snapshot: (run) => { d.snap = run; }, data: d.handed }, use: async (name) => name === "db" ? { doc: () => ({
    onSnapshot: (next) => { const tell = (now, waits = false) => next({ exists: now !== null, data: () => now, metadata: { fromCache: false, hasPendingWrites: waits } }); parent.setTimeout(() => { d.hear = tell; tell(parent.kept()); d.heard = true; }, d.late); },
    get: async () => { const now = parent.kept(); await parent.rest(d.mode === "lands" ? 1 : 12); return { exists: now !== null, data: () => now, metadata: { fromCache: false } }; },
    set: async (value) => {
      parent.saves++;
      const how = d.mode, once = d.once && (d.mode = "lands"), now = JSON.stringify(value), { put, rest, kept, setTimeout: later } = parent, hear = d.hear, back = () => hear(kept());
      // As the real one does: a save shows here at once as pending, and a refused one gives way to what's kept, before or after the page hears no.
      later(() => hear(JSON.parse(now), true));
      if (how === "fails") { await rest(1); back(); throw new Error("no"); }
      if (how === "fails, then goes back") { await rest(1); later(back, 1); throw new Error("no"); }
      if (how === "refused, lands later") { d.after.push(() => put(now)); await rest(1); back(); throw new Error("no"); }
      if (how === "hangs") return new Promise((done, fail) => d.stuck.push((lands) => { if (lands) put(now); else back(); lands ? done() : fail(new Error("no")); }));
      if (how === "slow") await rest(6);
      put(now);
      if (how === "lands, says no") throw new Error("no");
    } }) } : null };
}`;

// With one device in use, nothing but its own taps may change its answers either.
// `SEEDS` is the first and last of others to try, like SEEDS=4-40, and `SLOW` how many times slower the browser is.
const { SEEDS = "1-3", SLOW = 1 } = process.env,
  [FROM, TO] = SEEDS.split("-").map(Number);
const inAnyOrder = (devicesInUse) => async () => {
  for (let seed = FROM; seed <= TO; seed++) {
    let n = seed * 7919;
    const any = (list) => list[Math.floor(((n = (n * 48271) % 2147483647) / 2147483647) * list.length)],
      steps = [],
      alone = devicesInUse.length === 1,
      p = await open(TRIP, { before: DEVICES });
    await p.cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(SLOW) });
    let own = "";
    await p.js(`devices[1].skew = ${any([0, -180_000, 240_000])}`);
    await p.js("(async () => { boot(0); boot(1); await opened(0); await opened(1); })()");
    // What each device shows, and what's in the record.
    const look = () =>
      p.js(`(async () => (await told(), { record: kept(), devices: [0, 1].map((at) => {
        const page = document.getElementById("device" + at).contentDocument, by = (id) => page.getElementById(id);
        if (page.querySelector("h1").textContent !== "Your answers") by("list").click();
        return { saved: by("next").textContent.startsWith("Saved"), shown: by("text").hidden ? "" : by("text").textContent, words: by("said").textContent };
      }) }))()`);
    const picked = (record) =>
      read(TRIP)
        .questions.filter((q) => record?.p[q.key])
        .map((q) => `${q.id}${record.p[q.key].toUpperCase()}${record.w[q.key] ? ` (${record.w[q.key]})` : ""}`)
        .join(" ");
    const check = async (when) => {
      const { record, devices } = await look(),
        told = `${when}, seed ${seed}: ${steps.join(", ")}`,
        stands = record?.done?.picks ?? null;
      if (alone) assert.equal(devices[0].shown, own, `an answer changed by itself, ${told}`);
      devices.forEach(({ saved, shown, words }, at) => {
        if (saved) assert.equal(stands, shown, `device ${at} says Saved for what isn't there, ${told}`);
        if (stands !== null && shown !== "" && stands !== shown)
          assert.notEqual(words, "", `device ${at} has no word of an old Done, ${told}`);
        if (when === "later" && !/^(Couldn't|Your answers still|Still)/.test(words))
          assert.equal(shown, picked(record), `device ${at} shows what isn't saved and doesn't say so, ${told}`);
      });
    };
    for (let i = 0; i < 40; i++) {
      const at = any(devicesInUse),
        step = any([
          "pick",
          "pick",
          "pick",
          "note",
          "note",
          "done",
          "done",
          "done",
          "land",
          "land",
          "gap",
          "reload",
          "update",
        ]),
        row = any([0, 1, 2]),
        letter = any(["a", "b"]);
      const mode = any([
        "lands",
        "lands",
        "slow",
        "fails",
        "fails, then goes back",
        "refused, lands later",
        "hangs",
        "lands, says no",
      ]);
      const once = any([true, false]);
      steps.push([at, step, row, letter, mode, once ? "once" : "on"].join(" "));
      // What it shows right at the tap, before any save has had time to go wrong.
      const tapped = await p.js(`(async () => {
        const d = devices[${at}], page = document.getElementById("device${at}").contentDocument, find = (what) => page.querySelector(what);
        const list = () => { if (find("h1").textContent !== "Your answers") find("#list").click(); }, go = () => { list(); find('.row[data-i="${row}"]').click(); };
        // How this step's saves go, and whether only the first does.
        d.mode = "${mode}"; d.once = ${once};
        if ("${step}" === "pick") { go(); find("[data-l=${letter}] .head").click(); taps["p${row}"] = { at: ${at}, when: performance.now(), is: find(".opt.picked")?.dataset.l ?? "" }; }
        if ("${step}" === "note") { go(); const n = find("#note"); if (n) { n.focus(); n.value = "note ${i}"; n.dispatchEvent(new Event("input", { bubbles: true })); taps["w${row}"] = { at: ${at}, when: performance.now(), is: n.value }; } }
        if ("${step}" === "done") { list(); find("#next").click(); }
        if ("${step}" === "land") { for (const land of [...d.after.splice(0), ...d.stuck.splice(0)]) land(${row > 0}); }
        if ("${step}" === "gap") d.hear(kept());
        if ("${step}" === "reload") { d.late = ${letter === "a" ? 1 : 12}; if (${alone}) { d.after = []; d.stuck = []; } for (const key in taps) if (taps[key].at === ${at}) delete taps[key]; boot(${at}); }
        if ("${step}" === "update") { d.late = ${letter === "a" ? 1 : 12}; boot(${at}, JSON.parse(JSON.stringify(d.snap()))); }
        const show = () => { list(); return find("#text").hidden ? "" : find("#text").textContent; }, now = ${alone && ["pick", "note"].includes(step)} ? show() : null;
        await ${["reload", "update"].includes(step) ? `opened(${at})` : "rest(10)"}; return now;
      })()`);
      await p.until(
        'Boolean(document.getElementById("device0").contentDocument.querySelector("h1") && document.getElementById("device1").contentDocument.querySelector("h1"))',
      );
      if (alone && step === "reload") own = (await look()).devices[0].shown;
      own = tapped ?? own;
      if (any([true, false])) await check("soon");
      await p.js("rest(30)");
      if (any([true, false])) await check("later");
    }
    // Once the connection is good and each device has had one more change, both show what the record holds.
    await p.js(
      "(async () => { for (const d of devices) { d.mode = 'lands'; for (const land of [...d.after.splice(0), ...d.stuck.splice(0)]) land(true); } await quiet(); })()",
    );
    for (const at of [0, 1])
      await p.js(
        `(async () => { const page = document.getElementById("device${at}").contentDocument; if (page.querySelector("h1").textContent !== "Your answers") page.getElementById("list").click(); page.querySelector('.row[data-i="${at}"]').click(); page.querySelector(".opt:not(.picked) .head").click(); await rest(40); await quiet(); })()`,
      );
    // The last tap on each answer stands, or a device has said since that it changed. A reload can lose what wasn't saved.
    const { taps, lastWord, now } = await p.js("(delete taps.p0, delete taps.p1, { taps, lastWord, now: kept() })");
    for (const [field, { when, is }] of Object.entries(taps)) {
      const stands = now?.[field[0]]?.[read(TRIP).questions[field[1]].key] ?? "";
      if (stands !== is)
        assert.ok(
          lastWord >= when,
          `${field} was ${is}, is ${stands} without a word, seed ${seed}: ${steps.join(", ")}`,
        );
    }
    const { record, devices } = await look();
    // Each has changed an answer since, so no Done from before may be back.
    assert.equal(record.done ?? null, null, `a Done taken back is back, seed ${seed}: ${steps.join(", ")}`);
    for (const { shown } of devices)
      assert.equal(shown, picked(record), `the end of seed ${seed}: ${steps.join(", ")}`);
    assert.deepEqual(p.errors, []);
    p.cdp.close();
  }
};
test(
  "two devices, bad saves and reloads in any order: Saved is true, an old Done has a warning, and nothing picked is lost",
  inAnyOrder([0, 1]),
);
test("one device, bad saves and reloads in any order: its answers change only by its own taps", inAnyOrder([0]));
