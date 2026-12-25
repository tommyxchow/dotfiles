// A day of answers as the log really has them, for each place that counts what was decided: `count` is what they all must say. Give it
// the time it is, and it's the log's entries, the newest first, each { id, at, kind, title, more, by, answers }.
const ask = (id, more) => ({
  id,
  key: `k${id}`,
  title: `Question ${id}`,
  pick: "a",
  says: "yes",
  note: "",
  back: false,
  doc: "",
  ...more,
});

export function decidedLog(now) {
  const entry = (id, minutes, title, answers = [], by = "nav") => ({
    id,
    at: now - minutes * 60_000,
    kind: "decided",
    title,
    more: "",
    by,
    repo: "",
    links: [],
    answers,
  });
  return {
    entries: [
      entry("again", 5, "111a", [ask("111")], "hq"), // HQ writes down what the sidebar already had.
      entry("back", 10, "Sent back 114", [ask("114", { pick: "", note: "show me more", back: true })]),
      entry("alone", 20, "The old computer goes"), // Decided in chat, with no question.
      entry("three", 30, "111a, 112a and 113a", [ask("111"), ask("112"), ask("113")]),
      entry("before", 26 * 60, "110a", [ask("110")]),
    ],
    count: 4,
  };
}
