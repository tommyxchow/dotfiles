// Answers sent from Docs or the sidebar, as one Decided entry in the activity log: what was picked,
// and what it was picked over.

import { exec, home } from "herdr";
import { plain } from "./markdown.js";

// As bin/activity.mjs allows.
const TITLE_MAX = 140, LOG_MS = 20_000;
const flat = (text) => plain(text ?? "").replace(/\s+/g, " ").trim();
const ended = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
// A doc's choice has its words as { text } and a sidebar's as a string.
const named = (option) => (flat(option?.label?.text ?? option?.label) || flat(option?.body?.text ?? option?.why)).replace(/\.$/, "");

// `asks` are the questions answered, each { id, key, title, options }, and `answers` what was said to
// each by its key, as { pick, note }.
export function decision(asks, answers) {
  const all = asks.map((ask) => {
    const { pick, note } = answers[ask.key], option = ask.options.find((o) => o.letter === pick), over = ask.options.filter((o) => option && o !== option);
    return { ask, pick: option ? pick : "", says: named(option), note: flat(note), over: over.map((o) => [o.letter, named(o)].filter(Boolean).join(", ")) };
  });
  const tags = all.map(({ ask, pick }) => `${ask.id ?? ""}${ask.id ? pick : ""}`).filter(Boolean), picked = all.map(({ says, note }) => says || note).filter(Boolean);
  // One answer has room for its question too.
  const words = all.length === 1 ? `${ended(capital(picked[0] ?? ""))} ${flat(asks[0].title)}` : capital(picked.join("; "));
  const title = [tags.length > 1 ? `${tags.slice(0, -1).join(", ")} and ${tags.at(-1)}` : tags[0], words].filter(Boolean).join(": ");
  return {
    title: title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).replace(/\s+\S*$/, "")}…` : title,
    more: all.map(({ ask, pick, says, note, over }) => [`${ask.id ? `${ask.id}. ` : ""}${ended(flat(ask.title))}`, pick && ended(`Picked ${[pick, says].filter(Boolean).join(", ")}`), over.length > 0 && ended(`Over ${over.join("; ")}`), note && ended(`Your note: ${note}`)].filter(Boolean).join(" ")).join("\n"),
  };
}

// `by` is the session that asked and `path` its doc. The answers have gone by now, so a log that
// can't be written says so in Herdr's log only.
export async function logDecision(asks, answers, { by = "", path = null }) {
  const { title, more } = decision(asks, answers), file = `${home().replace(/\\/g, "/")}/.local/bin/activity`;
  const r = await exec("node", [file, "add", "decided", `--more=${more}`, `--by=${by}`, ...(path ? [`--link=${path}`] : []), "--", title], { timeout: LOG_MS }).catch((err) => ({ code: 1, stderr: String(err) }));
  if (r.code !== 0) console.log(`activity add decided: ${r.stderr.trim().split("\n")[0]}`);
}
