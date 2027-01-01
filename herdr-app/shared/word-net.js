// A safety net under every box you type in. It holds the words each was last read with, and lets go of them only once a fresh read of what's kept has them,
// or you sent, dropped or took them out yourself. What a box does with its words has many steps, and with its memory full Herdr can stop any of them.
// Whatever comes of that, words whose box is gone and that are kept nowhere are put back as a draft, beside what's there. So a mistake anywhere above this
// costs you a line too many, and not the words.
//
// It only ever adds a draft: it sends nothing, and changes nothing that's kept. What you take out just before Herdr stops something can be back once.
//
// Nothing in here may stop a panel from starting. So each entry is looked at by itself, and a list it can't read is set aside as it is.

import { checking, panes, props } from "herdr";
import { isSwapping } from "./handoff.js";
import { focused, setShared, shared } from "./one-read.js";

const KEY = "tc.words.net";
const RUNS = "tc.words.net.runs"; // Which engine started last. Two run side by side for some seconds as Herdr swaps in a fresh one.
const WAIT_MS = 12_000; // After a reload the next box has up to ten seconds to take the words over (`OVERDUE_MS` in keep-typing.js).
const ANEW_MS = 2000; // A guess. From another engine no box can, and only the one that still runs for a moment can have them kept yet.
const BEAT_MS = 500; // Each letter would write all of them to disk. As long as a box's own words wait for a rest.
const UNHEARD_MS = 2000; // A page keeps what it heard of well before this.
const MOST_MS = 60_000; // Between two tries of what never works, a guess. Each waits twice as long as the one before it.
const TIMES = 3; // A guess. Memory can be there again a call later.
const OVER_MS = 60_000; // A guess. One that still runs this long after another started is no old one on its way out.
const LAND_MS = 10_000; // A guess, as is the hour. A write nobody heard the end of by then is done again, and after twice as long each time.
const LAND_MOST_MS = 3_600_000;
const MOST = 1_000_000; // Letters on disk, a guess. What's over that is held in memory, and never dropped.

// By mod. It outlives a reload, and what's on disk outlives the script engine too.
const all = (globalThis[Symbol.for("tc.words.net")] ??= {});
const own = (globalThis[Symbol.for("tc.words.net.engine")] ??= {
    engine: Math.random().toString(36).slice(2),
    isSaid: false,
    seen: null,
    overAt: 0,
  }),
  { engine } = own;
// Whether another engine has started since this one: what's left is that one's to put back. Also while nobody can tell, and in a trial run of our code.
const isOver = () => {
  try {
    if (checking()) return true;
    if (!own.isSaid) {
      setShared(RUNS, engine);
      own.isSaid = true;
    }
    const last = shared(RUNS) ?? engine;
    if (last !== engine && last !== own.seen) Object.assign(own, { seen: last, overAt: Date.now() });
    return last !== engine && Math.abs(Date.now() - own.overAt) < OVER_MS;
  } catch {
    return true;
  }
};
const mine = new Set(); // The mods whose storage it is while this copy of the code runs.
// Those let go that another engine had written down, and when they were typed: another of a mod's storages can still have them on its disk.
const gone = (globalThis[Symbol.for("tc.words.net.gone")] ??= new Map());
// What Herdr says of a box that went with its page. Anything else is a look that was stopped.
export const isReleased = (e) => /released/.test(e?.message ?? "");
// What's known of a box, for as long as its page has it. Held from here, every page that closed stayed in memory (2027-01-01).
const ats = new WeakMap();
class Held {
  constructor(input, more) {
    this.input = input;
    Object.assign(
      this,
      { net: null, by: null, place: null, pane: null, words: null, when: 0, shown: "", since: 0 },
      more,
    );
  }
  get input() {
    return this.weak?.deref() ?? null;
  }
  set input(input) {
    this.weak = input && new WeakRef(input);
  }
  get at() {
    return ats.get(this.input) ?? null;
  }
}
const newId = () => `${Date.now().toString(36)} ${Math.random().toString(36).slice(2)}`;

const linesOf = (text) =>
  (text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
// Whether all of `words` is in one of `texts`: each of its lines, or with more typed before or after it on those. Two versions that go on from the same
// words have those once (`typedOver` in doc-answers.js), so a line can also be the start of one there and the rest of another.
export function isIn(texts, words) {
  const lines = linesOf(words),
    whole = lines.join("\n");
  return (
    !lines.length ||
    texts.some((text) => {
      const there = linesOf(text);
      return (
        lines.every(
          (line) =>
            there.some((one) => one === line || one.startsWith(line) || one.endsWith(line)) ||
            there.some((end) => {
              const start = line.endsWith(end) ? line.slice(0, -end.length).trim() : "";
              return start && there.some((one) => one !== end && one.startsWith(start));
            }),
        ) ||
        (whole.length > 3 && there.join("\n").includes(whole))
      );
    })
  );
}

// Whether one of `texts` has just these lines, one after the other. With more or less on one of them it says something else, as "merge" does in "Do not merge".
export const isWhole = (texts, words) =>
  texts.some((text) => `\n${linesOf(text).join("\n")}\n`.includes(`\n${linesOf(words).join("\n")}\n`));

// `words` put under `now` where that has all of them and says more: what you made shorter is a version of its own there. Otherwise null.
export const under = (now, words) => (now && isIn([now], words) && !isWhole([now], words) ? `${now}\n${words}` : null);

// What `words` go on from, of what's kept: all of a shorter one they have in them, or nothing. They take its place then, and come under any other.
export const startOf = (kept, words) => (kept && isIn([words], kept) ? kept : "");

const entryOf = (input) => {
  for (const list of Object.values(all)) {
    const one = list.find((one) => one.input === input);
    if (one) return one;
  }
  return null;
};
export const isHeld = (input) => Boolean(entryOf(input));
// Herdr keeps a mod's storage apart for each `props`, so each of those has the list, and is written again once it isn't what's held any more.
const copy = () => JSON.stringify(props() ?? null);
// Whether what comes for it is still yours to keep. After a press that closed it, it's for nobody.
const isItsOwn = (one) => Boolean(one.input && (one.at?.takes ?? one.at?.isOpen)?.());
// What's in it that nobody told of, like a letter whose change was stopped. Gives what it has.
const reads = (one, isMoving = false, words = one.input.value()) => {
  if (words !== one.shown) {
    if (!isMoving) one.place = one.at.place?.() || one.place; // Words are for what their box was for as they came, and it can be for something else since.
    // With a word taken out it's a version of its own, whatever else has it with more around it. Noted right here, since its box can be gone by the next look.
    const isLess =
      linesOf(words).length > 0 &&
      ((one.words !== null && one.isLess) || (isIn([one.shown], words) && !isWhole([one.shown], words)));
    one.shown = words;
    holds(one, words);
    one.isLess = isLess;
  }
  return words;
};
// Its page keeps what's in it. Never an empty one: you emptied it yourself and its page heard of that, or its words weren't put in yet.
const asks = (one) => one.words?.trim() && one.at.keeps?.();
// Which question, request or comment that's for.
const nameOf = (place) =>
  place?.request ??
  place?.comment?.id ??
  (place?.key ? `${place.page ?? ""}|${place.key}` : (place?.edit ?? place?.id ?? null));
// Whether its box is for something else by now than what the words held were typed for.
const isMoved = (one, now = one.at?.place?.()) => Boolean(one.place && now) && nameOf(now) !== nameOf(one.place);
const placeOf = (one) => {
  const now = one.at?.place?.();
  if (now && (one.words === null || !isMoved(one, now))) one.place = now;
  return one.place;
};
// `from` is the entry they come from, whose word taken out is this one's to remember.
const holds = (one, words, from = null) => {
  const isLess = Boolean(from?.isLess && from.words !== null && isWhole([words], from.words));
  one.net.version++;
  Object.assign(one, { words, when: Date.now(), isStored: false, isLess, isLet: false, typedFor: one.place });
};
const drops = (one) => {
  if (one.words !== null) one.net.version++;
  if (one.isAnew) gone.set(one.id, one.when);
  one.words = null;
};

// What its box held for something else, by itself from here on.
const setsApart = (one) => {
  const place = one.place ?? placeOf(one), // Typed before that was for anything, it belongs to what it's for now.
    apart = new Held(null, {
      id: newId(),
      net: one.net,
      place,
      words: one.words,
      when: one.when,
      isLess: one.isLess,
      since: Date.now(),
    });
  one.net.list.push(apart);
  drops(one);
  return apart;
};

// A letter of yours, before anything else is done with it.
export function heard(input) {
  const one = entryOf(input);
  if (!one || !isItsOwn(one)) return;
  const { version } = one.net;
  reads(one);
  if (one.net.version !== version) one.net.writesSoon();
}
// Before our own code puts `words` in a box. What you typed there stays held: in the same box if that's in the new words too, and otherwise by itself, which
// this gives. With `isJoined` they're what you typed in two boxes, put together.
export function sets(input, words, isJoined = false) {
  const one = entryOf(input);
  if (!one) return null;
  let apart = null;
  if (isItsOwn(one)) reads(one, true); // By now its page can say what it's for next.
  if (one.words !== null) {
    if ((isJoined || isIn([words], one.words)) && !isMoved(one)) holds(one, words, one);
    else apart = setsApart(one);
  }
  one.shown = words;
  one.isLet = false; // You cancelled what was in it, and not these.
  placeOf(one); // The same box can be for something else from here on.
  return apart;
}
// Once a box has the `words` our own code put in it. What another one held for the same question is this one's to hold by now, or a word you then put in the
// middle left the version without it behind.
export function has(input, words) {
  const one = entryOf(input),
    name = one && nameOf(one.place);
  for (const other of name ? one.net.list : []) {
    if (other === one || other.words === null || nameOf(other.place) !== name || !isIn([words], other.words)) continue;
    if (!isWhole([words], other.words) && (other.isLess || one.net.isOpenNow(other))) continue; // You took something out in that one, which isn't done yet.
    holds(one, words, other);
    drops(other);
    one.net.checks(one); // They can be what's kept by now, which is no news.
  }
}
// What a box has, for whoever asks that on the way: with the net told too no letter is read and then forgotten.
export function wordsIn(input) {
  const words = input.value(),
    one = entryOf(input);
  tries(() => one && words !== one.shown && isItsOwn(one) && reads(one, false, words));
  return words;
}
// What came for a box while it was closed is for nobody. Asked before it opens for something else.
export function skips(input) {
  const one = entryOf(input);
  if (one) one.shown = input.value();
}
// Those of `sets`, once you have them in another box.
export function letsGo(apart) {
  if (apart) drops(apart);
}
// Its question has another name from here on, as HQ rewords it, and it's still the one these words are for.
export function goesAlong(input) {
  const one = entryOf(input);
  if (one) one.typedFor = one.place = one.at?.place?.() || one.place;
}
// You removed these comments, with what was typed in them just now.
export function letsAbout(ids) {
  for (const list of Object.values(all))
    for (const one of list) {
      if (one.words === null || !ids.has(nameOf(one.place))) continue;
      if (one.input) lets(one.input);
      else drops(one);
    }
}
// You dropped what's in this box, as with Cancel.
export function lets(input) {
  const one = entryOf(input);
  if (!one) return;
  drops(one);
  one.isLet = true;
  try {
    one.shown = input.value();
  } catch (e) {
    if (!isReleased(e)) throw e; // Its box is gone with an older copy, which is no reason to stop a press on Remove.
  }
}
// `to` has all of `from` from here on, as the box that was away for a reload.
export function goesOn(from, to) {
  const [was, now] = [entryOf(from), entryOf(to)];
  if (!was || !now || was === now || was.words === null) return;
  const words = to.value();
  if (!isIn([words], was.words)) return;
  now.shown = words;
  holds(now, words, was);
  drops(was);
}
// Another one each time a box told of a letter, words were let go of or the list was written to disk, for who waits between asking `keepBoxes` and a restart.
// It only reads memory.
export const savedMark = () =>
  Object.entries(all)
    .flatMap(([mod, list]) => [mod, list.length, ...new Set(list.map(({ net }) => `${net.version} ${net.wroteAt}`))])
    .join();
// The mods whose list on disk isn't known to be right: it lacks words that are nowhere else, or still has some you sent or removed, which would come back.
// Only the mod itself can write there, and Herdr says a moment later that it landed. It only reads. Asked right after `keepBoxes`, which finds what's saved.
export const behindOnDisk = () =>
  Object.keys(all).filter((mod) => {
    const nets = new Set(all[mod].map(({ net }) => net).filter(Boolean)),
      newest = newests[mod];
    if (newest) nets.add(newest);
    try {
      return [...nets].some((net) => !net.isOnDisk());
    } catch {
      return true; // With its memory full Herdr can't say.
    }
  });
// What's kept by now, as right before a press takes it along.
export function looksAtAll() {
  for (const list of Object.values(all)) for (const one of [...list]) one.net.checks(one);
}

// Has `does` keep or put back what's held, unless that was tried just now.
const inTurn = (one, now, does) => {
  if (one.triedFor !== one.words) Object.assign(one, { triedFor: one.words, nextAt: 0, gap: UNHEARD_MS });
  if (now < one.nextAt) return;
  one.nextAt = now + one.gap;
  one.gap = Math.min(one.gap * 2, MOST_MS);
  tries(does);
};
const tries = (does) => {
  try {
    does();
  } catch (e) {
    console.log(`words that are held couldn't be kept yet: ${e?.message ?? e}`);
  }
};

// As Herdr closes, with `does` what has each box keep what it heard of. Says whether all of it is kept, or on its way there.
export function keepsAll(does) {
  const nets = [...new Set(Object.values(all).flatMap((list) => list.map(({ net }) => net)))];
  let isAll = true;
  for (const net of nets) isAll = net.readsAll() && isAll;
  isAll = does() !== false && isAll;
  const isKept = (one) => one.net.checks(one) === true || one.net.isWaiting(one),
    each = (does) => {
      for (const net of nets)
        for (const one of net.list)
          try {
            does(one);
          } catch (e) {
            if (isReleased(e)) continue; // It's gone, and the last round says whether its words are safe.
            isAll = false;
            console.log(`a box that couldn't keep its words: ${e?.message ?? e}`);
          }
    };
  each((one) => isKept(one) || one.net.isElsewhere(one));
  each((one) => isKept(one) || (isItsOwn(one) && asks(one)));
  each((one) => {
    // With its box gone it's safe on disk too, where its panel finds it as it opens.
    if (!isKept(one) && (!one.isStored || !one.place || one.net.isOpenNow(one))) isAll = false;
  });
  for (const net of nets)
    try {
      isAll = net.saysAsTyped() && isAll;
    } catch (e) {
      isAll = false;
      console.log(`nobody can tell whether what you see is kept: ${e?.message ?? e}`);
    }
  // Or what was let go just now is there after a restart. The others are in another mod's storage, which that one's own panel writes.
  for (const net of nets) if (mine.has(net.mod)) tries(() => net.isWritten() || net.writes());
  return isAll;
}

// What each storage of a mod is known to have: `has` as it was last written, and whether that `landed`. It outlives a build, since a closed page's is read by nobody.
const proofs = (globalThis[Symbol.for("tc.words.disk")] ??= {});
// The newest net of each mod, for the copies of this file in the others, also once it holds nothing.
const newests = (globalThis[Symbol.for("tc.words.newest")] ??= {});

export class WordNet {
  // `kept(place, words)` reads what's there now, all texts that can have them, and `puts(place, words)` adds a draft. A place is plain data that says what the words
  // are for, and never has text of a terminal, and `has(place)` says whether it's one this is for.
  // `waits(place, from)` is for words that are on their way there: they're held on, and not put back beside those. With `from` it leaves out the ones that
  // went on from just that.
  // `kept` gives null for one that's for nothing yet, and `follows(place)` has it go along with a doc that moved, and says whether it did.
  // `isNothing(place, words)` is for those that say nothing, as only the quote a comment began with.
  constructor(mod, { has, kept, puts, waits = null, follows = null, isNothing = null }) {
    this.mod = mod;
    mine.add(mod);
    this.isNothing = isNothing;
    this.has = has;
    this.kept = kept;
    this.puts = puts;
    this.waits = waits;
    this.follows = follows;
    this.version = 1;
    this.disks = new Map();
    this.wroteAt = 0;
    this.list = all[mod] ??= [];
    for (const one of this.list) one.net = this; // Those of the build before, whose boxes are gone.
    newests[mod] = this;
    this.proofs = proofs[mod] ??= new Map();
    if (!own.isSaid) isOver(); // So an older engine hears of this one, also with nothing held here.
    this.panes = null;
    this.typing = null; // Gives what has the keyboard, with its `input`, and `left` for a stand-in.
  }
  get key() {
    return `${KEY}.${this.mod}`;
  }
  get disk() {
    const name = copy();
    // Not written by this copy yet, so its first look does that. Taken for written, words you dropped right after a reload stayed there for good.
    if (!this.disks.has(name)) this.disks.set(name, { text: null, version: null, others: [] });
    return this.disks.get(name);
  }
  // `at` is { place(), isOpen(), takes() }: what its words are for, whether it's a box you can see, which one of an older build never is, and for one that's
  // on its way out whether it still takes letters. `had()` is what its page knows it has, `isDone()` says false where it can be opened again, and `keeps()` has that
  // keep what's in there, for a letter it never heard of.
  // Asked as a box is made, and again as it gets the keyboard, since Herdr can have stopped the first.
  on(input, at) {
    let one = entryOf(input);
    ats.set(input, at);
    if (one) Object.assign(one, { by: this, net: this });
    else {
      one = new Held(input, { id: newId(), net: this, by: this, shown: at.had() });
      this.list.push(one);
    }
    tries(() => {
      placeOf(one);
      one.pane = focused()?.pane ?? null;
    }); // Herdr can stop that, and the next look does it again.
  }
  isOpen(one) {
    if (!one.input || one.by !== this || !one.at.isOpen()) return false;
    return !one.pane || (this.panes ?? panes()).some(({ pane }) => pane === one.pane);
  }
  // Whether what's kept has them, or null where that can't be read: put back then, they'd be there again each time.
  checks(one) {
    if (one.words === null) return true;
    try {
      if (!placeOf(one)) return null;
      if (this.follows?.(one.place)) this.version++;
      const kept = this.isNothing?.(one.place, one.words) ? [one.words] : this.kept(one.place, one.words);
      if (!kept) return null;
      if (!this.isKeptIn(kept, one)) return false;
      drops(one);
      return true;
    } catch (e) {
      console.log(`words that are held couldn't be looked for: ${e?.message ?? e}`);
      return null;
    }
  }
  // While you have them before you it's to be just what the box says. Once that's gone, more around them is enough, or an older version is there beside the
  // one that went on from it.
  isKeptIn(texts, one) {
    if (!isIn(texts, one.words)) return false;
    if (isWhole(texts, one.words)) return true;
    // You made it less than what's kept, and that holds once its box is gone, and in another engine.
    if (!one.isLess && this.isOpenNow(one)) {
      Object.assign(one, { isLess: true, isStored: false });
      this.version++;
    }
    return !one.isLess;
  }
  isOpenNow(one) {
    try {
      return this.isOpen(one) && one.input.value() !== undefined;
    } catch (e) {
      if (isReleased(e)) return false;
      throw e; // Herdr stopped that, and nobody can tell.
    }
  }
  isWaiting(one) {
    return Boolean(this.waits) && this.isKeptIn(this.waits(one.place), one);
  }
  // With its words in another box for the same thing they're that one's to keep from here on. Our own code put them there, so that one may not know they're unsaved.
  isElsewhere(one) {
    const name = nameOf(one.place);
    for (const other of this.list) {
      if (other === one || nameOf(other.place) !== name) continue;
      try {
        if (!this.isOpen(other)) continue;
        const words = other.input.value();
        if (!isIn([words], one.words) || (!isWhole([words], one.words) && (one.isLess || this.isOpenNow(one))))
          continue;
        other.shown = words;
        holds(other, words, one);
        drops(one);
        return true;
      } catch {} // Another look tells.
    }
    return false;
  }
  // As a page starts: the boxes of the one before can still be read. Says whether each could be, apart from those that are gone.
  readsAll() {
    let isAll = true;
    for (const one of this.list)
      for (let times = 1; ; times++)
        try {
          if (!one.input) break;
          if (isItsOwn(one)) reads(one);
          // For nobody, or for what a page that was stopped didn't open: nobody can tell.
          else if (one.by === this && one.at.isDone?.() === false && one.input.value() !== one.shown) isAll = false;
          break;
        } catch (e) {
          if (isReleased(e)) break;
          if (times < TIMES) continue;
          isAll = false;
          break;
        }
    return isAll;
  }
  // Whether the box with the keyboard says just what's kept. An older box can have saved over it since, and then no words are held for it.
  saysAsTyped() {
    const { input, left } = this.typing?.() ?? {},
      one = input && entryOf(input);
    if (!one) return true;
    let words;
    try {
      if (one.isLet) return true; // You cancelled those.
      // Or its page has closed it. A stand-in halfway to its own box says it's closed too. One that nobody took over in time is, and one whose box is
      // for something else by now.
      if (!this.isOpen(one) && (!left?.real || left.isOver || !left.real.to.isIts())) return true;
      words = input.value();
    } catch (e) {
      if (isReleased(e)) return true;
      throw e;
    }
    if (!linesOf(words).length) return true;
    const place = placeOf(one);
    if (!place || this.isNothing?.(place, words)) return Boolean(place);
    // What they were typed for, where a stopped Add left them in a box that's for the next one by now.
    const { typedFor } = one,
      isNext = typedFor && nameOf(typedFor) !== nameOf(place),
      kept = [place, ...(isNext ? [typedFor] : [])].flatMap((one) => this.kept(one, words) ?? []),
      waits = this.waits?.(place) ?? [],
      held = this.list.filter(
        (other) =>
          other.words !== null && other.isStored && [nameOf(place), nameOf(typedFor)].includes(nameOf(other.place)),
      );
    // One that waits with what you took out since goes over what's kept, once its page is there.
    if (one.isLess && this.waits?.(place, words).some((text) => isIn([text], words) && !isWhole([text], words)))
      return false;
    return isWhole([...kept, ...waits, ...held.map((other) => other.words)], words);
  }
  // Twice a second, from a panel of the mod and in its own turn. Says whether it put something back.
  looks() {
    if (!own.isSaid) isOver(); // Herdr stopped that before.
    this.reads();
    const now = Date.now();
    let isBack = false;
    tries(() => (this.panes = panes())); // Herdr copies the list each time it's asked, and there's a box for each question of a doc.
    for (const one of [...this.list]) {
      try {
        one.isOpen = false;
        one.isHeard = one.by === this && isItsOwn(one);
        if (one.isHeard) reads(one);
        if (one.words !== null && isMoved(one)) {
          setsApart(one); // Its page was stopped halfway to something else.
          placeOf(one);
        }
        if (!this.isOpen(one)) continue;
        one.isOpen = true;
        one.since = 0;
      } catch {} // Its copy is gone, or Herdr stopped it, and nobody can tell which.
    }
    this.panes = null;
    for (const one of [...this.list]) tries(() => (isBack = this.looksAt(one, now) || isBack)); // Each by itself, since Herdr can stop any.
    if (!this.isWritten()) this.writes();
    return isBack;
  }
  looksAt(one, now) {
    let isBack = false;
    const isKept = this.checks(one);
    if (one.isOpen) {
      if (isKept === false && now - one.when >= UNHEARD_MS) inTurn(one, now, () => this.isWaiting(one) || asks(one));
      return false;
    }
    if (isKept) {
      // One that's only closed can open again.
      if (!one.isHeard && (!one.input || one.by !== this || one.at.isDone?.() !== false))
        this.list.splice(this.list.indexOf(one), 1);
      return false;
    }
    // Put by us on the list of what waits for its page, and off it by now: that page took it, where you can have changed or sent it since.
    if (isKept === false && this.waits) {
      if (this.isWaiting(one)) return false;
      if (one.taken === one.words) {
        drops(one);
        return false;
      }
    }
    one.since ||= now;
    if (isOver()) return false;
    if (this.isElsewhere(one) || isKept === null || now - one.since < (one.isAnew ? ANEW_MS : WAIT_MS)) return false;
    inTurn(one, now, () => {
      this.puts(one.place, one.words);
      isBack = true;
      if (!this.checks(one) && this.isWaiting(one)) one.taken = one.words;
    });
    return isBack;
  }
  // Whether what's kept or on its way has those words, as `isKeptIn` says, and changes nothing.
  isSaved({ place, words, isLess }, isOpen = false) {
    const texts = [
      ...(this.isNothing?.(place, words) ? [words] : (this.kept(place, words) ?? [])),
      ...(this.waits?.(place) ?? []),
    ];
    return isWhole(texts, words) || (!isLess && !isOpen && isIn(texts, words));
  }
  isOnDisk() {
    // Each picture window has a storage of its own that no later one opens, so words only there are as good as gone, and ones left there never come back.
    const disks = [...this.proofs].filter(([name]) => !JSON.parse(name)?.overlay).map(([, disk]) => disk),
      has = ({ id, words }) => disks.some((disk) => disk.has.some((one) => one.id === id && one.words === words)),
      isHeld = (it) => this.list.some((one) => one.id === it.id && one.words === it.words);
    return (
      disks.every(({ write, landed, has }) => write === landed && has.every((it) => isHeld(it) || this.isSaved(it))) &&
      this.list.every((one) => one.words === null || has(one) || (one.place && this.isSaved(one, this.isOpenNow(one))))
    );
  }
  get proof() {
    const name = copy();
    if (!this.proofs.has(name))
      this.proofs.set(name, { has: [], write: null, landed: null, at: 0, gap: LAND_MS, isTold: false });
    return this.proofs.get(name);
  }
  isWritten() {
    const proof = this.proofs.get(copy());
    return (
      this.disk.version === this.version &&
      (!proof || proof.write === proof.landed || Date.now() - proof.at < proof.gap) // Nobody heard whether that landed.
    );
  }
  writesSoon() {
    if (Date.now() - this.wroteAt >= BEAT_MS || isSwapping()) this.writes();
  }
  // The newest first, for as many as there's room for.
  writes() {
    if (!this.reads()) return; // What's there isn't set aside yet.
    const { disk, proof } = this,
      others = disk.others.map((one) => JSON.stringify(one));
    const waits = this.list.filter(({ words }) => words !== null).sort((a, b) => b.when - a.when),
      texts = [];
    let size = 0;
    const fits = waits.filter((one) => {
      const text = JSON.stringify({
        id: one.id,
        place: one.place,
        words: one.words,
        when: one.when,
        isLess: one.isLess || undefined,
        engine,
      });
      if (size + text.length > MOST) return false;
      size += text.length;
      texts.push(text);
      return true;
    });
    const write = {};
    try {
      const gap = disk.version === this.version ? Math.min(2 * proof.gap, LAND_MOST_MS) : LAND_MS;
      Object.assign(proof, { at: Date.now(), gap });
      proof.write = write; // Before it, since Herdr can stop it once it's written.
      const text = texts.length + others.length ? `[${[...texts, ...others].join(",")}]` : null;
      if (text === null) localStorage.removeItem(this.key);
      else localStorage.setItem(this.key, text);
      Object.assign(disk, { text, version: this.version });
      proof.has = fits.map(({ id, place, words, isLess }) => ({ id, place, words, isLess }));
      for (const one of waits) one.isStored = fits.includes(one);
      this.wroteAt = Date.now();
      localStorage.flush().then(
        () => {
          if (proof.write === write) Object.assign(proof, { landed: write, isTold: false }); // With another one since, that's the one to wait for.
        },
        (e) => {
          if (proof.write === write) disk.version = null; // It's written again.
          if (proof.isTold) return; // Twice a second would fill the log.
          proof.isTold = true;
          console.log(`nobody can tell whether words that are held reached the disk: ${e?.message ?? e}`);
        },
      );
    } catch (e) {
      disk.version = null;
      if (proof.isTold) return;
      proof.isTold = true;
      console.log(`words that are held couldn't be written down yet: ${e?.message ?? e}`);
    }
  }
  // What another engine wrote: the one before this, or while this one starts the one that still runs. Says whether it has all of it.
  reads() {
    let text;
    try {
      text = localStorage.getItem(this.key) ?? null;
      const { others: left } = this.disk;
      if (text === this.disk.text && (!left.length || isOver())) return true; // Left alone for another engine, they're this one's once that is gone.
      const others = JSON.parse(text ?? "[]").filter((one) => one?.engine !== engine),
        isOne = (one) => typeof one?.words === "string" && Boolean(one.place);
      if (others.some((one) => !isOne(one))) this.setsAside(others.filter((one) => !isOne(one)));
      const list = others.filter(isOne),
        isLeft = isOver(), // The other has taken over what was written here, and its own is left alone.
        isSame = isLeft && this.isWritten();
      if (!isLeft) this.takes(list);
      if (!this.proofs.has(copy())) this.proof.has = JSON.parse(text ?? "[]").filter(isOne);
      Object.assign(this.disk, { text, version: isSame ? this.version : 0, others: isLeft ? list : [] });
      return true;
    } catch (e) {
      console.log(`words held from before couldn't be read: ${e?.name ?? e}`); // The message can have a piece of them in it.
      if (!(e instanceof SyntaxError || e instanceof TypeError)) return false;
      try {
        this.setsAside(text);
        this.disk.text = text;
        return true;
      } catch {
        return false;
      }
    }
  }
  // Those another engine had.
  takes(list) {
    for (const { id, place, words, when, isLess = false } of list) {
      if (when <= gone.get(id)) continue;
      const one = this.list.find((one) => one.id === id);
      if (!one)
        this.list.push(new Held(null, { id, net: this, place, words, when, isLess, isAnew: true, isStored: true }));
      else if (when > one.when) Object.assign(one, { words, when, isLess, since: 0 });
      this.version++;
    }
  }
  // As it is, under what was set aside before.
  setsAside(what) {
    const key = `${this.key}.unread`,
      had = localStorage.getItem(key),
      text = typeof what === "string" ? what : JSON.stringify(what);
    if (!had?.includes(text)) localStorage.setItem(key, had ? `${had}\n${text}` : text);
  }
}
