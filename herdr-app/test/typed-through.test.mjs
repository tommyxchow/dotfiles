// One text typed letter by letter, and corrected, while its box is taken away and comes back: the sidebar and Docs start over, once or twice, the
// other of two windows is hidden, shown or closed, yours is minimized, Herdr closes, and a request goes to a session and back with a key every few milliseconds. In the end it's kept
// once, exactly as typed. any-order.test.mjs has whole words, which can't tell "Ship tod" and "today" apart, and seldom a key in the frame a box closes.
//
//   RUNS=200 node --test herdr-app/test/typed-through.test.mjs     more of them
//   STOPS=0.1 has Herdr stop one save in ten, right before it or right after, as on a busy computer
//   SEED=17 SAYS=1 node --test herdr-app/test/typed-through.test.mjs     one again, with what it did
import { STOPPED, random, rounds } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import {
  ASKS,
  becomes,
  docNotes,
  docWith,
  hides,
  inADoc,
  notes,
  opens,
  secondInbox,
  slowBoard,
  stillDown,
} from "./last-key.mjs";
import { begins } from "./your-words.mjs";

// FIRST is the seed to start from, which typed-through-2.test.mjs sets for the other half.
const { SEED, FIRST = 1, RUNS = SEED ? 1 : 6 } = process.env,
  STOPS = Number(process.env.STOPS ?? 0),
  SAVED = STOPS ? 5000 : 3100, // A box keeps its words within a second of the last key, or two after the first where they go on, and later where a save was stopped.
  TEXT = "ship the new menu today and tell them about it after all of that is done ".repeat(99);

rounds("what you type is kept once and whole, however often its box goes and comes back", {
  from: Number(SEED ?? FIRST),
  grouped: true,
  runs: Number(RUNS),
  atOnce: 6, // Eight ended at 991 of the 1024 MB they may have, and on Windows some went over (12/31).
  begins: async (it) => {
    const where = it.some(["the Inbox", "the Inbox", "Home", "the board", "a doc"]),
      isDoc = where === "a doc",
      isHome = where !== "the Inbox",
      page = await begins(it, { calm: true, home: isHome, asBoard: where === "the board" }), // Home is half the code of a round, which stays in memory.
      other = it.chance(0.75) && (await secondInbox(it)),
      sides = [page.by.side, ...(other ? [other] : [])],
      place = isDoc ? "its question" : where === "the board" ? "request 1" : it.some(["question 10", "request 1"]),
      doc = isDoc && (await inADoc(it, page)),
      by = { ...page.by, yours: isHome ? page.by.docs : it.some(sides) },
      wrong = [];
    let typed = "",
      was = [{ at: 0, typed, isSure: true }], // What you had typed after each key: { at, typed, isSure }, `isSure` where the box that stands in took it.
      isAway = false, // Whether a session has the request, so it has no box.
      steps = 0,
      isBare = false, // Whether the doc's question has its choices in other words.
      isClosed = !other,
      shows = null, // While a window is hidden, what shows it again.
      hidden = null;
    await it.pass(2500);
    // The window the keyboard isn't in. Nothing says which one you're looking at but that.
    const theirs = () => hidden ?? sides.findLast((panel) => panel !== it.keyboard?.panel),
      kept = () =>
        isDoc
          ? docNotes()
          : place === "request 1"
            ? [host.state.shared["tc.asks.words"]?.drafts[1]?.words ?? ""]
            : [...notes()],
      gets = () => {
        if (!isHome && (by.yours.isGone || by.yours === hidden))
          by.yours = sides.find((panel) => panel !== hidden && !panel.isGone);
        return isDoc ? doc.opensDoc() : opens(it, { by }, place, "yours");
      },
      isThere = () => it.keyboard && it.boxes.some(({ box }) => box === it.keyboard.box),
      // Whether a box that's still to come back has what you typed since the last start, which is kept once it's there or given up on.
      typing = () => Object.values(globalThis[Symbol.for("tc.typing")] ?? {}),
      isHeld = () => typing().some(({ left }) => left),
      // Whether the box that stands in has the keyboard, and hasn't given its words to the real one yet. It keeps each letter at once.
      stands = () => typing().some(({ box }) => box?.left && !box.left.real && box.input === it.keyboard?.box),
      isKept = async () => {
        await it.pass(3000);
        if (isHeld()) {
          for (let i = 0; i < 9 && isHeld(); i++) await it.pass(1000); // Ten seconds from the start at most.
          await it.pass(SAVED);
        }
        if (isDoc && !isThere()) await gets(); // Ten seconds without its doc take the box away.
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
          const words = it.keyboard.box.value(),
            isSure = !STOPS && stands();
          becomes(it, letter === "\b" ? words.slice(0, -1) : words + letter);
          typed = letter === "\b" ? typed.slice(0, -1) : typed + letter;
          was = [...was, { at: it.now, typed, isSure }].slice(-300);
          await it.pass(it.some(gaps));
        }
      },
      next = (many) => TEXT.slice(typed.length, typed.length + many);
    await gets();
    await types(TEXT.slice(0, 4));
    if (STOPS) {
      const roll = random(1 + Math.floor(it.roll() * 1e6));
      host.refuseShared = host.afterShared = (key) => {
        if (
          (it.isTimer || it.isKey) &&
          /^tc\.(side\.answers|words\.typed|asks\.words|docs\.answers)$/.test(key) &&
          roll() < STOPS / 2
        )
          throw new Error(STOPPED);
      };
    }
    return {
      kept,
      often: { types: 5, corrects: 2, starts: 4, waits: 2, moves: 3, restarts: 2, minimizes: 1 },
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
          if (isDoc) {
            // Its choices can have got other words. It can fail to be read, be gone or ask nothing, for longer than its box waits.
            if (it.chance(0.2)) isBare = !isBare;
            const away = it.some([ms, ms, 12_000]),
              how = it.some(["slow", "slow", "slow", "fails", "fails", "gone", "quiet"]),
              text = docWith(isBare ? ASKS.replace("it's wider", "it has more room") : ASKS);
            Object.assign(doc.disk, {
              fails: how === "fails",
              ms: how === "slow" ? Math.max(20, away) : 20,
              text:
                how === "gone" ? null : how === "quiet" ? "# Pick a font\n\nVerdict: good, nothing for you\n" : text,
            });
            it.after(away, () => {
              Object.assign(doc.disk, { fails: false, ms: 20, text });
              if (it.chance(0.7)) void doc.docs.view.load(doc.docs.cx); // As Docs hears of it, now or at its next look.
            });
          } else slowBoard(it, ms);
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
        // Herdr closes at any moment and is opened again. All that a box that stands in took is kept, and of the real one all but its last second.
        restarts: async () => {
          if (shows) return false;
          const least = Math.max(
              was.findLastIndex(({ isSure }) => isSure),
              was.findLastIndex(({ at }) => at <= it.now - SAVED),
              0,
            ),
            may = was.slice(least).map((one) => one.typed.trim());
          await it.starts({ restart: true });
          if (it.chance(0.2)) await it.starts({ restart: true }); // Before anyone had seen to it.
          await it.pass(4000); // The board has been read by then.
          for (let i = 0; i < 12 && isHeld(); i++) await it.pass(1000);
          const now = kept().join(" | ");
          if (!may.includes(now.trim()))
            wrong.push(
              `Herdr closed on ${JSON.stringify(may.at(-1))} for ${place} in ${where}, and kept is ${JSON.stringify(now)}, not even ${JSON.stringify(may[0])}, with ${JSON.stringify(stillDown().map(({ words }) => words))} written down`,
            );
          typed = now;
          was = [{ at: 0, typed, isSure: true }];
          if (!isAway) await gets();
          return `with ${JSON.stringify(now)} kept`;
        },
        // Yours isn't drawn for longer than anything waits for it.
        minimizes: async () => {
          if (shows || !it.keyboard) return false;
          const isMid = it.chance(0.7),
            { panel } = it.keyboard,
            ms = it.some([1000, 12_000, 35_000]);
          if (isMid) {
            slowBoard(it, 600);
            await it.starts();
            await it.pass(20);
            await types(next(3), [20]);
          }
          const back = hides(panel);
          await it.pass(ms);
          back();
          it.isDirty = true;
          await it.pass(2500);
          for (let i = 0; i < 12 && isHeld(); i++) await it.pass(1000);
          if (!isAway && !isThere()) {
            if (!isHome) by.yours = panel;
            await gets();
          }
          return `for ${ms} ms${isMid ? ", as it starts over" : ""}`;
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
