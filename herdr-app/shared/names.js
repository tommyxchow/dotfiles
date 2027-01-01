// How a name looks beside what's said of it, in one place. Weight says what a thing is: a name is medium, and all that's beside or under it regular.
// A page's title and what a card is for are semibold or larger, a step over both. Color says how loud it is.
//
// A task and the character that does it are two names side by side, or one over the other. In one gray and one weight they read as three words of a
// sentence, "Undo last Warbler" (Tommy, 12/25: "the name should be more distinguishable"). So the task is the name, and who does it is quiet.
import { lookOf, textStyle } from "./look.js";

export const nameWeight = textStyle.name;
// A list of one-line rows has nothing under a name to tell it from, so its titles are regular, in every section and on every page. So are titles
// that are whole sentences, like what happened and what you asked. Two lists right under each other had two weights (Tommy, 12/28: "it looks like
// it has bolder font weights than the activity section"). What needs you says so by its red or its mark, and what's new by its dot.
export const rowWeight = textStyle.row;
export const NAME_WIDER = 1.06; // Than the weight words are measured in.
// The red of a name that waits on you or went wrong. It's the stronger of the theme's two for words, since the other is faint on the open row in light.
export const nameRed = (t) => t.needs_count;
// Whether an agent's is, by how it stands. One that works on while its doc has a question for you isn't: the question is in the Inbox by itself.
export const isLoud = ({ state }) => ["blocked", "wrong"].includes(state);
// `under` is where a title over them both comes first, and `needs` where it waits on you or went wrong. `alone` is for a list of one-line rows.
export const taskWords = (t, el, { under = false, needs = false, alone = false } = {}) =>
  (alone ? rowWeight : nameWeight)(el).text_color(needs ? nameRed(t) : under ? t.muted : t.foreground);
export const whoWords = (t, el) => el.text_color(lookOf(t).faint);
