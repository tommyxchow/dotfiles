// Where each agent stands in the list by priority, so a move there means something: one goes up when it starts to need you, and down
// when it's finished. Sessions at work keep the order they were started in, whatever each of them just did.

// The groups, from the top. One that waits for CI or for a command of its own isn't finished, so it stays among those at work.
const GROUPS = ["blocked", "wrong", "working", "done", "idle"];
export const groupOf = (status) => (status === "waiting" ? "working" : GROUPS.includes(status) ? status : "idle");
// The one of several states that says where they all stand, like a session's and its helpers'.
export const highest = (states) =>
  states.reduce((top, one) => (GROUPS.indexOf(groupOf(one)) < GROUPS.indexOf(groupOf(top)) ? one : top), "idle");

// How long one has to have stopped before it moves down. Its mark says so at once, so nothing waits on this. Of 823 stops on 2026-12-24
// that went on again, 120 did within 10 seconds and 257 within 30.
export const SETTLES_MS = 30_000;
// The same for one back at work, which can stand in a folded group until then.
export const STARTS_MS = 10_000;
// And for one with a command of its own still running, like the watch on its CI. It goes on as that ends, but a server it left running
// never does, so it isn't forever.
export const RUNS_MS = 15 * 60_000;
// One that moves takes along those that will within this, and the next to move waits as long, so that several make one move.
const TOGETHER_MS = 8_000;
// The list is drawn at least twice a minute while it's in sight.
const UNSEEN_MS = 60_000;

const RESTS = new Set(["done", "idle"]),
  NOW = new Set(["blocked", "wrong"]);

export class CalmOrder {
  // `kept` is what `keeps` gave before the panel loaded again.
  constructor(kept = []) {
    this.places = new Map(kept); // address -> { in, at, since, seen }: its group, when it joined that, since when it stands another way, and when it was last seen to stand there.
    this.movedAt = -Infinity;
    this.due = null; // When the next one moves, or null.
  }

  // `list` has each as { address, status, at, stays, settles }: `at` is since when it stands so, `stays` is
  // set for one that isn't through with where it is, and `settles` is how long it has to have stopped. Gives whether any place changed.
  // As the list `opens` nobody has a place in it in mind yet, so each goes where it stands.
  look(list, now = Date.now(), { opens = false } = {}) {
    const { places } = this,
      off = [];
    let moved = false;
    for (const { address, status, at = now, stays = false, settles = SETTLES_MS } of list) {
      const to = groupOf(status),
        its = places.get(address);
      if (!its) {
        places.set(address, { in: to, at, seen: now });
        moved = true;
        continue;
      }
      // One that did more while nobody looked is the latest again. A quick word in sight moves nothing.
      if (RESTS.has(its.in) && RESTS.has(to) && now - its.seen > UNSEEN_MS) its.at = Math.max(its.at, at);
      if (its.in === to || stays) {
        its.seen = now;
        delete its.since;
      } else {
        // It counts from now, or from when it stopped where nobody looked then. In sight its own stop says nothing, since a helper of its
        // can have been what still worked.
        if (its.since === undefined)
          its.since =
            RESTS.has(to) && !(now - its.seen <= UNSEEN_MS) ? Math.min(now, Math.max(at, its.at, its.seen ?? 0)) : now;
        else if (RESTS.has(to) && settles < its.settles) its.since = now; // Its command ended, so it goes on now or is through.
        its.settles = settles;
        off.push({ its, to, by: its.since + (to === "working" ? STARTS_MS : settles) });
      }
    }
    // What needs you or went wrong is never late, and one you've answered or opened has nothing more to say there.
    const atOnce = ({ its, to }) =>
        opens || NOW.has(to) || its.in === "blocked" || (RESTS.has(its.in) && RESTS.has(to)),
      waits = (one) => (atOnce(one) ? now : Math.max(one.by, this.movedAt + TOGETHER_MS)),
      next = Math.min(...off.map(waits));
    this.due = off.length ? next : null;
    if (next > now) return moved;
    const left = [];
    for (const one of off) {
      const { its, to } = one;
      if (!atOnce(one) && one.by - TOGETHER_MS > now) {
        left.push(one);
        continue;
      }
      // One you've only looked at since it finished keeps its place among those.
      if (!(RESTS.has(its.in) && RESTS.has(to))) its.at = its.since;
      its.in = to;
      its.seen = now;
      delete its.since;
      moved = true;
    }
    this.movedAt = now;
    this.due = left.length ? Math.min(...left.map(waits)) : null;
    return moved;
  }

  in(address) {
    return this.places.get(address)?.in ?? "idle";
  }
  // Which of two is higher, each { address, born }. One not looked at yet is last. At work, by when each was `born`, so a new one joins
  // at the end. What needs you, by who has waited longest, for the same reason. What's finished, the latest first, since you've been past
  // the rest.
  sort(a, b) {
    const one = this.places.get(a.address),
      two = this.places.get(b.address);
    if (!one || !two) return Number(!one) - Number(!two);
    const by = GROUPS.indexOf(one.in) - GROUPS.indexOf(two.in);
    if (by) return by;
    if (one.in === "working") return a.born - b.born;
    return RESTS.has(one.in) ? two.at - one.at || b.born - a.born : one.at - two.at || a.born - b.born;
  }

  // For the next load, without those `gone`.
  keeps(gone = (_address) => false) {
    for (const address of this.places.keys()) if (gone(address)) this.places.delete(address);
    return [...this.places].map(([address, { in: group, at }]) => [address, { in: group, at }]);
  }
}
