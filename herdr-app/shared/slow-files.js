// Files that never open. macOS can leave an open in a synced folder waiting for good, and a list that reads one doc after another stopped
// there with all that came after it. So a read that brings nothing for a while is given up, whoever asked goes on without it, and that file
// is let be for some time. What is given up still takes a place in Herdr till it ends, so there's a limit on those too.

import { readTextFile } from "herdr";

export const SLOW = Symbol("slow"); // What comes of a file that was given up, in place of its text.
const SLOW_MS = 1500, // Far more than any file on this computer takes.
  AGAIN_MS = 10 * 60_000, // Twice as long after each try that fails too, or a file that never opens would add six a day more for every hour.
  // All our panels together may wait for 1024 things (at-most.js), a reload counts twice, and the lists need room as well. Past the first of
  // these only files that never failed are asked for, so a folder that doesn't open can't keep out a doc that does. Past the second none are.
  LOST_MANY = 200,
  LOST_MOST = 300,
  NAP_MS = 250;

// What every load goes by: which files are let be, and how many reads hang. What one load asked for and gave up is its own (`load`), since a
// panel that closes in the middle never hears of its reads again, and those say nothing of the files.
export class SlowFiles {
  constructor() {
    this.late = new Map(); // By path, those given up: { again, tries, gaveUp }, where `again` is when it may be asked for once more.
    this.lost = new Map(); // How many reads of each were given up and haven't ended.
    this.came = 0; // When one last ended, since on a busy computer they're all slow and still get on.
  }

  // Whether a file is let be now.
  holds(path, now = Date.now()) {
    const late = this.late.get(path),
      lost = [...this.lost.values()].reduce((all, one) => all + one, 0);
    return lost >= (late ? LOST_MANY : LOST_MOST) || now < (late?.again ?? 0);
  }
  // One that opens says that no read of it hangs anymore, also those of a panel that closed, which never end.
  opened(path) {
    this.came = Date.now();
    this.late.delete(path);
    this.lost.delete(path);
  }
  // `from` is when the read began. Reads of one file that were under way together are one try.
  giveUp(path, from, now) {
    const late = this.late.get(path);
    if (!late || from >= late.gaveUp) {
      const tries = (late?.tries ?? 0) + 1;
      this.late.set(path, { tries, again: now + AGAIN_MS * 2 ** (tries - 1), gaveUp: now });
    }
    this.lost.set(path, (this.lost.get(path) ?? 0) + 1);
  }

  load(pause) {
    return new Load(this, pause);
  }
}

// The reads of one load. `pause` is its panel's own, which never ends once that closes.
class Load {
  constructor(files, pause) {
    this.files = files;
    this.pause = pause;
    this.open = new Set(); // Those under way that it didn't give up yet.
    this.nap = null;
    this.naps = 0;
  }

  // Starts to read one, by `each` (at-most.js) where that says when, for `wait`.
  ask(path, each = (go) => go()) {
    const { files } = this,
      one = { path, from: 0, isIn: false, giveUp: null, text: null };
    if (files.holds(path)) one.text = Promise.resolve(SLOW);
    else {
      one.text = each(
        () =>
          new Promise((is, no) => {
            if (files.holds(path)) return is(SLOW); // Many were given up while this one waited its turn.
            const late = files.late.get(path);
            if (late) late.again = Date.now() + AGAIN_MS; // One that tries it again is enough.
            one.from = Date.now();
            one.giveUp = () => is(SLOW);
            this.open.add(one);
            const ended = (tell) => (got) => {
              this.open.delete(one);
              files.opened(path);
              tell(got);
            };
            (async () => readTextFile(path))().then(ended(is), ended(no)); // Herdr can refuse one at once, and not as a promise.
          }),
      );
    }
    const isIn = () => (one.isIn = true);
    one.text.then(isIn, isIn);
    return one;
  }

  // Gives up those that had their time, all at once, so many of them cost one wait and not one each.
  sweep(now = Date.now()) {
    const given = [];
    for (const one of this.open) {
      if (now - Math.max(one.from, this.files.came) < SLOW_MS) continue;
      this.open.delete(one);
      this.files.giveUp(one.path, one.from, now);
      one.giveUp();
      given.push(one.path);
    }
    if (given.length)
      console.log(`${given[0]}${given[1] ? ` and ${given.length - 1} more` : ""}: no answer, so tried again later`);
  }

  // What comes of one that was asked for: its text, null for none, or SLOW. It counts pauses beside the time, or a window that stood still for
  // two seconds would give up files that are in already.
  async wait(one) {
    let { came } = this.files;
    this.naps = 0;
    while (!one.isIn) {
      this.nap ??= this.pause(NAP_MS).then(() => {
        this.nap = null;
        this.naps++;
      });
      await Promise.race([one.text.catch(() => {}), this.nap]);
      if (came !== this.files.came) {
        ({ came } = this.files);
        this.naps = 0;
      } else if (this.naps >= SLOW_MS / NAP_MS) this.sweep();
    }
    return one.text;
  }
}
