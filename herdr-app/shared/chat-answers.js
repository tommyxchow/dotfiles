// Reads an answer out of a message typed in chat, like "20c 21a" or "170: show all of it", so a question
// answered there leaves the sidebar's Inbox as one answered in Docs does. bin/activity.mjs runs it on
// each message through a hook. It imports nothing, so Node tests it directly.
//
// It only reads what is written as an answer, since taking a question away that is still open is worse
// than leaving one that isn't: a number counts only for a question open now, a letter only when that
// question has that choice, and both only where a line starts with them, past a word or two like "ok go
// with". A pick followed by another choice of its question, like "20a, no 20b" or "20a, actually b", isn't sure either. Anything looser is
// for the session to mark, with `activity answer`.

// What can come before the first pick on a line.
const LEAD =
  /^(?:(?:ok|okay|k|yes|yeah|yep|ya|yea|sure|go|do|lets|let's|let|with|i|i'll|ill|pick|picks|choose|for|then|and|so|answers?|take|going)[\s,:.!-]+)*/i;
const PICK = /^\**([A-Z]{0,2}\d{1,4})([a-z])\**(?![\w'])/i;
const NOTE = /^\**([A-Z]{0,2}\d{1,4})\**(?:\s*(?::(?!\d)|[-–—]\s)\s*|(?=\?))/i;
// What a pick is followed by. "20b looks off" and "20a or 20b" name a choice without picking it.
const PICKED =
  /^\s*(?:$|[,;:.!()–—-]|(?:actually|also|and|but|for now|instead|please|pls|plus|thanks|then|though|tho|with|works)\b)/i;
// "20: a" and "20 - b, but smaller". A letter that words follow is their first word, as in "a bit bigger" or "b-tree".
const LONE = /^([a-z])(?![\w'’])(?=\s*(?:$|[,;:!–—]|[.-](?!\w)|(?:please|pls|thanks)\b))/i;
// A letter on its own, as in "20a, actually b". "a" and "i" are words too, so they count only where the words end or say how it is.
const LETTER =
  /(?<![\w'’.-])(?:([b-hj-z])(?![\w'’-]|\.\w)|([ai])(?=\s*(?:$|[,;:!?)]|\.(?!\w)|(?:please|pls|thanks|instead|actually|is|was|would|looks|seems|works|wins|feels|reads)\b)|['’]s\s))/gi;
const namesAnother = (words, ask, pick) =>
  [...words.matchAll(LETTER)].some(([, one, word]) => {
    const letter = (one ?? word).toLowerCase();
    return letter !== pick && ask.options.some((option) => option.letter === letter);
  });
// What a line of its own starts a second thought with.
export const SECOND =
  /^(?:[a-z](?:\s+instead)?[\s.!]*$|go with\b|(?:actually|no|nah|wait|sorry|rather|make it|scratch that|on second thought|i mean|i meant|oops|let['’]?s|change)\b)/i;
// Between two picks.
const BETWEEN = /^(?:[\s,;.&+/]|and\b|then\b)+/i;
// Words after a pick that ask about it, so the question is still open. "can you also" is a request, not a question.
const ASKS =
  /^\s*(?:\?|[,;:.–—-]?\s*(?:but|tho|though|what|why|how|does|would|or|hm+|wait|not sure|unless|which|when|where|who|did|(?:is|are|does|did|should|would|could|wo|ca)n['’]?t|is|are|should|do(?:n['’]?t)?(?=\s+(?:i|we|you|they)\b)|(?:can|could|will)(?!\s+you\b))\b[^\n]*\?)/i;
// Said of something else to do, however the line starts. A misread is put right with `activity answer`, so
// these lists needn't grow.
const REQUEST = /\b(?:can|could|will|would)\s+(?:you|we)\s+(?:also|please|pls)\b/i;
const asksAbout = (words) => ASKS.test(words) && !REQUEST.test(words);
// Where Docs and the sidebar end the answers they send, which are recorded as they go, with a doc's comments after them.
const SENT =
  /\n\nAnswered in (?:Docs|the sidebar)(?:, on "[^\n]*")?\.\s*(?:$|\n\nApart from those answers, my comments on (?:parts of that doc|"[^\n]*") \()/;
// How a message of comments alone starts, from Docs and from Changes. A line of one can look like an answer.
const COMMENTS =
  /^\s*My (?:comments on "[^\n]*", from Docs \(|review comments on your changes in [^\n]*, sent from Herdr's Changes panel\.)/;
// Claude Code puts a tag with an id at both ends of what is pasted, as Docs and the sidebar paste theirs.
// What someone pastes is as often the question as an answer, so only what's typed around it is read.
const PASTED = /<pasted_content id="([^"\n]*)"[^>\n]*>[\s\S]*?<\/pasted_content id="\1">/g;
// Another session's words, or the harness's own, which come in as a message does.
const NOT_TYPED =
  /<(?:hc\s+from=|(?:agent-message|cross-session-message|task-notification|system-reminder|command-name|local-command|bash-(?:input|stdout))\b)/;

const NAMED = /(?<![\w.])([A-Z]{0,2}\d{1,4})([a-z])(?![\w'’])/gi;
export const typedIn = (message) => message.replace(/\r/g, "").replace(PASTED, "\n");
export const isTyped = (message) => {
  const typed = typedIn(message);
  return Boolean(typed.trim()) && !SENT.test(typed) && !COMMENTS.test(typed) && !NOT_TYPED.test(typed);
};

// `open` is the questions open now, each { id, options: [{ letter }] }. Gives { ask, pick, note } for each
// one answered, in the order they were, with the last word on a question said twice. A question asked
// about its pick comes with the note alone, which sends it back.
export function answersTyped(message, open) {
  const found = new Map(),
    unsure = new Set(),
    asked = (id) => {
      const same = open.filter((ask) => String(ask.id ?? "").toLowerCase() === id.toLowerCase());
      return same.length === 1 ? same[0] : null;
    };
  if (!isTyped(message)) return [];
  let latest = null;
  const take = (one) => {
    found.delete(one.ask);
    found.set(one.ask, one);
    unsure.delete(one.ask);
    latest = one;
  };
  // Another choice named after a question's pick, in words not read as a pick. A bare letter is of `one`, the pick it follows.
  const doubt = (words, one = SECOND.test(words) ? latest : null) => {
    if (one?.pick && namesAnother(words, one.ask, one.pick)) unsure.add(one.ask);
    for (const [, id, letter] of words.matchAll(NAMED)) {
      const ask = asked(id),
        pick = ask && found.get(ask)?.pick,
        other = letter.toLowerCase();
      if (pick && other !== pick && ask.options.some((option) => option.letter === other)) unsure.add(ask);
    }
  };
  for (const line of typedIn(message).split("\n")) {
    if (/^\s*>/.test(line)) continue; // Quoted, so said before.
    const words = line.trim().replace(/^[-*]\s+/, "");
    let rest = words.slice(LEAD.exec(words)[0].length),
      last = null;
    const picks = [];
    for (;;) {
      const picked = PICK.exec(rest),
        ask = picked && asked(picked[1]),
        pick = picked?.[2].toLowerCase();
      if (!ask || !ask.options.some((option) => option.letter === pick)) break;
      last = { ask, pick, note: "", from: rest };
      picks.push(last);
      rest = rest.slice(picked[0].length);
      const gap = BETWEEN.exec(rest)?.[0].length ?? 0;
      if (!PICK.test(rest.slice(gap))) break;
      rest = rest.slice(gap);
    }
    if (last) {
      if (asksAbout(rest)) Object.assign(last, { pick: null, note: last.from });
      else if (!PICKED.test(rest)) {
        doubt(words);
        continue;
      } else last.note = rest.replace(/^[\s,;:.–—-]+/, "").trim();
      picks.forEach(take);
      doubt(rest, last);
      continue;
    }
    const noted = NOTE.exec(words),
      ask = noted && asked(noted[1]),
      note = noted && words.slice(noted[0].length).trim();
    if (!ask || !note) {
      doubt(words);
      continue;
    }
    const lone = LONE.exec(note),
      letter = lone?.[1].toLowerCase(),
      after = lone && note.slice(1);
    if (
      lone &&
      !asksAbout(after) &&
      !namesAnother(after, ask, letter) &&
      ask.options.some((option) => option.letter === letter)
    ) {
      take({ ask, pick: letter, note: after.replace(/^[\s,;:.!–—-]+/, "").trim() });
      doubt(after);
      continue;
    }
    // "20a", then "20: only on the wide one", is one answer, unless those words ask about the pick.
    const before = found.get(ask),
      pick = before && !asksAbout(note) ? before.pick : null;
    found.delete(ask);
    found.set(ask, { ask, pick, note: pick && before.note ? `${before.note}\n${note}` : note });
    doubt(note, { ask, pick });
  }
  return [...found.values()].filter(({ ask }) => !unsure.has(ask)).map(({ ask, pick, note }) => ({ ask, pick, note }));
}
