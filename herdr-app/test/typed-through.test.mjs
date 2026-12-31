// One text typed letter by letter, and corrected, while its box is taken away and comes back: the sidebar and Docs start over, once or twice, the
// other of two windows is hidden, shown or closed, and a request goes to a session and back with a key every few milliseconds. In the end it's kept
// once, exactly as typed. any-order.test.mjs has whole words, which can't tell "Ship tod" and "today" apart, and seldom a key in the frame a box closes.
//
//   RUNS=200 node --test herdr-app/test/typed-through.test.mjs     more of them
//   STOPS=0.1 has Herdr stop one save in ten, right before it or right after, as on a busy computer
//   SEED=17 SAYS=1 node --test herdr-app/test/typed-through.test.mjs     one again, with what it did
import { STOPPED, random, rounds } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { becomes, hides, notes, opens, secondInbox, slowBoard, stillDown } from "./last-key.mjs";
import { begins } from "./your-words.mjs";

const { SEED, RUNS = SEED ? 1 : 16 } = process.env,
  STOPS = Number(process.env.STOPS ?? 0),
  TEXT = "ship the new menu today and tell them about it after all of that is done ".repeat(99);

rounds("what you type is kept once and whole, however often its box goes and comes back", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins: async (it) => {
    const where = it.some(["the Inbox", "the Inbox", "Home", "the board"]),
      isHome = where !== "the Inbox",
      page = await begins(it, { calm: true, home: isHome, asBoard: where === "the board" }), // Home is half the code of a round, which stays in memory.
      other = it.chance(0.75) && (await secondInbox(it)),
      sides = [page.by.side, ...(other ? [other] : [])],
      place = where === "the board" ? "request 1" : it.some(["question 10", "request 1"]),
      by = { ...page.by, yours: isHome ? page.by.docs : it.some(sides) },
      wrong = [];
    let typed = "",
      isAway = false, // Whether a session has the request, so it has no box.
      steps = 0,
      isClosed = !other,
      shows = null, // While a window is hidden, what shows it again.
      hidden = null;
    await it.pass(2500);
    // The window the keyboard isn't in. Nothing says which one you're looking at but that.
    const theirs = () => hidden ?? sides.findLast((panel) => panel !== it.keyboard?.panel),
      kept = () =>
        place === "request 1" ? [host.state.shared["tc.asks.words"]?.drafts[1]?.words ?? ""] : [...notes()],
      isThere = () => it.keyboard && it.boxes.some(({ box }) => box === it.keyboard.box),
      // Whether a box that's still to come back has what you typed since the last start, which is kept once it's there or given up on.
      isHeld = () => Object.values(globalThis[Symbol.for("tc.typing")] ?? {}).some(({ left }) => left),
      isKept = async () => {
        await it.pass(3000);
        for (let i = 0; i < 9 && isHeld(); i++) await it.pass(1000); // Ten seconds from the start at most.
        const now = kept().join(" | ").trim();
        if (now !== typed.trim())
          wrong.push(
            `for ${place} in ${where} you typed ${JSON.stringify(typed)}, and kept is ${JSON.stringify(now)}, with ${JSON.stringify(stillDown().map(({ words }) => words))} written down`,
          );
        if (!isAway && !isThere()) wrong.push(`the keyboard is gone from the box for ${place} in ${where}`);
      },
      types = async (letters, gaps = [20, 60, 90, 200]) => {
        for (const letter of letters) {
          if (!isThere()) return false;
          const words = it.keyboard.box.value();
          becomes(it, letter === "\b" ? words.slice(0, -1) : words + letter);
          typed = letter === "\b" ? typed.slice(0, -1) : typed + letter;
          await it.pass(it.some(gaps));
        }
      },
      next = (many) => TEXT.slice(typed.length, typed.length + many);
    await opens(it, { by }, place, "yours");
    await types(TEXT.slice(0, 4));
    if (STOPS) {
      const roll = random(1 + Math.floor(it.roll() * 1e6));
      host.refuseShared = host.afterShared = (key) => {
        if (
          (it.isTimer || it.isKey) &&
          /^tc\.(side\.answers|words\.typed|asks\.words)$/.test(key) &&
          roll() < STOPS / 2
        )
          throw new Error(STOPPED);
      };
    }
    return {
      kept,
      often: { types: 5, corrects: 2, starts: 4, waits: 2, moves: 3 },
      wrong: () => wrong,
      ends: async () => (await isKept(), wrong),
      does: {
        types: async () => {
          const letters = next(it.some([1, 2, 5, 9]));
          return (await types(letters)) ?? JSON.stringify(letters);
        },
        corrects: () => (typed.length > 6 ? types("\b".repeat(it.some([1, 3]))) : false),
        starts: async () => {
          const ms = it.some([0, 0, 200, 600, 1500]),
            disk = it.some([0, 0, 8, 20, 50, 300]); // The log tells of a request that goes right as its box comes back.
          slowBoard(it, ms);
          it.slowDisk(disk);
          await it.starts();
          const isTwice = it.chance(0.25); // As two updates close together can start one copy.
          if (isTwice) {
            await it.pass(it.some([0, 20, 300]));
            await it.starts({ isNew: false });
          }
          await it.pass(20); // The next letter comes once the window is drawn with the new copy.
          return `with the board after ${ms} ms and the disk after ${disk}${isTwice ? ", twice" : ""}`;
        },
        waits: async () => {
          const ms = it.some([100, 600, 1000]);
          await it.pass(ms);
          return `${ms} ms`;
        },
        rests: isKept,
        // Its box goes by itself, with keys on their way to it, and is there again once it's back with you.
        moves: async () => {
          if (place !== "request 1") return false;
          const goes = !isAway;
          const isAsItStarts = goes && it.chance(0.4), // Its box closes before the keyboard is back in it.
            says = () =>
              page.by.activity([
                "ask",
                "1",
                goes ? "working" : "needs-you",
                `Step ${++steps}`,
                ...(goes ? [] : ["--step", "Paste it"]),
              ]);
          if (!goes) await it.pass(2500);
          if (isAsItStarts) {
            it.slowDisk(it.some([2, 5, 8, 12]));
            await it.starts();
            it.after(1, says);
            for (let i = 0; i < 50 && !isThere(); i++) await it.pass(1);
          } else says();
          isAway = goes;
          if (goes) await types(next(300), [2, 5, 9, 16]); // Till there's no box to type in.
          await it.pass(2500);
          if (!goes && !isThere()) {
            if (!isHome) by.yours = sides.find((panel) => panel !== hidden && !panel.isGone);
            await opens(it, { by }, place, "yours");
          }
          return goes ? `a session has it${isAsItStarts ? ", as it starts over" : ""}` : "it's yours again";
        },
        hides: async () => {
          if (isClosed) return false;
          if (shows) {
            shows();
            shows = hidden = null;
            it.isDirty = true;
            return "it shows again";
          }
          if (!it.keyboard) return false;
          hidden = theirs();
          shows = hides(hidden);
          return "the other window is hidden";
        },
        closes: async () => {
          if (isClosed || !it.keyboard || it.chance(0.6)) return false;
          it.closes(theirs());
          isClosed = true;
        },
      },
    };
  },
});
