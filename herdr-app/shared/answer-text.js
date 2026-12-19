// The words an answer goes out in, from the Docs page and from the sidebar. No host calls, so
// Node tests it directly.

// `said` is { [question's key]: { pick, note } }.
export const isAnswered = (answer) => Boolean(answer?.pick || answer?.note?.trim());

// What goes to the session: "20c 21a", as a reply typed in chat would, then each note. A name is
// in quotes, since a message that starts with a slash would be a command. `title` is the doc's,
// or null when the questions aren't all from one.
export function answerText(title, questions, said, where = "in Docs") {
  const of = (q) => q.id ?? `"${q.title}"`, picked = questions.filter((q) => said[q.key]?.pick), noted = questions.filter((q) => said[q.key]?.note?.trim());
  const picks = picked.map((q) => (q.id ? `${q.id}${said[q.key].pick}` : `${of(q)} ${said[q.key].pick}`)).join(picked.every((q) => q.id) ? " " : "\n");
  const notes = noted.map((q) => `${of(q)}: ${said[q.key].note.trim().split(/\r?\n/).join("\n    ")}`);
  return `${[picks, ...notes].filter(Boolean).join("\n")}\n\nAnswered ${where}${title ? `, on "${title}"` : ""}.`;
}
