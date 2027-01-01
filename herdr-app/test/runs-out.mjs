// Herdr's script engine with its memory full, for a test: any call into Herdr can throw then, so our code stops halfway.
import { host } from "./fake-host.mjs";
import { InputState } from "./fake-modules/gpui-base.mjs";

const ASKS = ["value", "set_value", "selected_range", "set_selected_range", "focus", "blur"];
let asksNow = null;
// Boxes that were to give up the keyboard and couldn't be told. What's typed there from then on is for nobody, if they closed.
export const stuck = new WeakSet();
// For a test's own timers, which Herdr refuses as well.
export const asksForTimer = () => asksNow?.();

const CHANGES = new Set(["set_value", "set_selected_range", "focus", "blur"]);
// Runs `does` with memory running out at the `nth` thing it asks of Herdr, and never with 0: for that one, or with `goesOn` from there on. Herdr can also be
// stopped right after it did that, for what changes something: with "after" only that one, with "since" all that comes next too. Says whether it was stopped.
export function runsOut(nth, goesOn, does) {
  const why = new Error("out of memory"),
    proto = InputState.prototype,
    was = Object.fromEntries(ASKS.map((name) => [name, proto[name]])),
    { shared } = host.state,
    { made } = InputState;
  const isLate = goesOn === "after" || goesOn === "since",
    staysOn = goesOn === true || goesOn === "since";
  let asked = 0;
  // Gives what's to be done once the call did its work.
  const asks = (changes = false) => {
    asked += 1;
    if (!nth || asked < nth || (asked > nth && !staysOn)) return () => {};
    if (asked === nth && isLate && changes)
      return () => {
        throw why;
      };
    throw why;
  };
  for (const name of ASKS)
    proto[name] = function (...all) {
      if (name === "focus") stuck.delete(this);
      if (name === "blur") stuck.add(this);
      const then = asks(CHANGES.has(name));
      if (name === "blur") stuck.delete(this);
      const gives = was[name].apply(this, all);
      then();
      return gives;
    };
  InputState.made = (input) => {
    asks();
    made?.(input);
  };
  let wrote = () => {};
  asksNow = () => asks();
  host.refuseShared = () => void (wrote = asks(true));
  host.afterShared = () => wrote();
  host.state.shared = new Proxy(shared, {
    get(all, key) {
      asks();
      return all[key];
    },
  });
  try {
    does();
    return false;
  } catch (e) {
    if (e !== why) throw e;
    return true; // Herdr draws the error, and everything stays as it was.
  } finally {
    Object.assign(proto, was);
    InputState.made = made;
    host.state.shared = shared;
    asksNow = null;
    delete host.refuseShared;
    delete host.afterShared;
  }
}
