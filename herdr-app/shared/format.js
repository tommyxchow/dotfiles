// How the mods write a time, a date, a duration and a count, so each reads the same everywhere. Which form goes where is
// "Numbers, times, and dates" in .claude/references/ui-words.md. By hand, since Herdr's engine has no Intl, and with nothing
// imported, so it runs in Node too. The status line keeps its own duration examples in test/formats.json.

// The first `most` of a list that says how many more there are, or all of it where that's one more: "and 1 more" takes the room the one would.
export const fewOf = (all, most) => (all.length > most + 1 ? all.slice(0, most) : all);

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Today and retro follow the wall clock. Five elapsed hours after midnight can be 4am or 6am.
export const STARTS = 5;
export function dayFrom(now, offset = 0) {
  const at = new Date(now);
  const day = at.getDate() + offset - (at.getHours() < STARTS ? 1 : 0);
  at.setHours(STARTS, 0, 0, 0);
  return at.setDate(day);
}

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// "3:40pm"
export function clock(at) {
  const d = new Date(at),
    hour = d.getHours();
  return `${hour % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

// Whole days between two times by the calendar, so 11pm to 1am is one. Rounded, since a day the clocks change isn't 24 hours.
export const daysAgo = (at, now) =>
  Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);

// When something happened, in fewer words the longer ago it was: "3:40pm" today, "Yesterday", "Fri" up to six days back,
// then "Dec 5", with its year when that isn't this one. `time` puts the clock after a day, where there's room for it.
// `within` is for the middle of a sentence, "yesterday", and `spelled` for one that has room, "yesterday", "Friday", "December 5".
export function day(at, { now = Date.now(), time = false, within = false, spelled = false } = {}) {
  const d = new Date(at),
    days = daysAgo(at, now),
    cut = (name) => (spelled ? name : name.slice(0, 3));
  if (days <= 0) return clock(at);
  if (days >= 7)
    return `${cut(MONTHS[d.getMonth()])} ${d.getDate()}${d.getFullYear() === new Date(now).getFullYear() ? "" : `, ${d.getFullYear()}`}`;
  const name = days > 1 ? cut(DAYS[d.getDay()]) : within || spelled ? "yesterday" : "Yesterday";
  return time ? `${name} ${clock(at)}` : name;
}

// "Friday, December 5", and the exact moment for a tooltip, "Friday, December 5, 2026 at 3:40pm".
export const longDay = (at) => {
  const d = new Date(at);
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
};
export const moment = (at) => `${longDay(at)}, ${new Date(at).getFullYear()} at ${clock(at)}`;

// The same as a tooltip (tip-face.js): how long ago first, which is what's asked, then the day and its time apart. `did` is what
// happened then, as "Updated", where nothing beside it says so.
export function momentTip(at, { did = "", now = Date.now() } = {}) {
  const minutes = Math.floor((now - at) / 60_000),
    days = daysAgo(at, now),
    year = new Date(at).getFullYear(),
    ago =
      minutes < 1
        ? "just now"
        : minutes < 60
          ? `${duration(now - at, { words: true })} ago`
          : minutes < 24 * 60 || days === 0
            ? `${count(Math.floor(minutes / 60), "hour")} ago`
            : days === 1
              ? "yesterday"
              : `${count(days, "day")} ago`;
  return {
    title: did ? `${did} ${ago}` : ago[0].toUpperCase() + ago.slice(1),
    under: `${longDay(at)}${year === new Date(now).getFullYear() ? "" : `, ${year}`} at ${clock(at)}`,
  };
}

// The same for a line that's read, like the end of a card: "today at 3:40pm", "yesterday at 3:40pm", and before that
// "Friday, December 5 at 3:40pm", with its year when that isn't this one.
export function dayAt(at, { now = Date.now() } = {}) {
  const days = daysAgo(at, now),
    year = new Date(at).getFullYear();
  return `${days <= 0 ? "today" : days === 1 ? "yesterday" : `${longDay(at)}${year === new Date(now).getFullYear() ? "" : `, ${year}`}`} at ${clock(at)}`;
}
// How long ago in the fewest letters, for the end of a row: "now", "5m", "2h", and from a day on as `day` has it.
export function agoShort(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "now";
  return minutes < 60 ? `${minutes}m` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)}h` : day(at, { now });
}
// Pull requests stay comparable even when they were updated weeks apart.
export function pullAge(at, now = Date.now()) {
  if (!at) return "";
  const days = Math.floor((now - at) / 86400_000);
  return days > 0 ? `${days}d` : agoShort(at, now);
}
export function pullDates({ at, opened }, now = Date.now()) {
  const ago = (when) => `${duration(now - when, { words: true })} ago`;
  return at ? `Updated ${ago(at)}${opened ? `, opened ${ago(opened)}` : ""}` : "";
}
// The last lines of a card on something saved, and read or not. The day is said once when both were today: "Updated today at
// 5:57pm", "Read at 5:58pm".
export const datesOf = (at, read, now = Date.now()) => [
  `Updated ${dayAt(at, { now })}`,
  ...(read
    ? [`Read ${[at, read].every((one) => daysAgo(one, now) <= 0) ? `at ${clock(read)}` : dayAt(read, { now })}`]
    : []),
];

// "1h 48m" where it's tight, its two largest units. A sentence or a tooltip has `words`, one unit spelled out: "3 minutes".
export function duration(ms, { words = false } = {}) {
  const minutes = Math.max(0, Math.floor(ms / 60_000)),
    hours = Math.floor(minutes / 60),
    days = Math.floor(hours / 24);
  if (words)
    return days
      ? count(days, "day")
      : hours
        ? count(hours, "hour")
        : minutes
          ? count(minutes, "minute")
          : "under a minute";
  const two = (n, unit, rest, less) => `${n}${unit}${rest ? ` ${rest}${less}` : ""}`;
  return days ? two(days, "d", hours % 24, "h") : hours ? two(hours, "h", minutes % 60, "m") : `${minutes}m`;
}

// "1,204", "1 file" and "1,204 files".
export const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const count = (n, one, many = `${one}s`) => `${thousands(n)} ${n === 1 ? one : many}`;
// What a Send takes, for its button: "4 and 8 comments", "4" or "8 comments".
export const saysWhatGoes = (answers, comments) =>
  answers ? `${thousands(answers)}${comments ? ` and ${count(comments, "comment")}` : ""}` : count(comments, "comment");

// "950", "1.2K", "12K", "1.2M", at most four characters, for a slot too tight for the number. Its tooltip has the whole one.
export function compact(n) {
  if (n < 1000) return String(n);
  const [of, unit] = n < 999_500 ? [n / 1000, "K"] : [n / 1_000_000, "M"];
  return `${of < 9.95 ? Math.round(of * 10) / 10 : Math.round(of)}${unit}`;
}

// The order of two paths, folder by folder, with "part-2" before "part-10".
export function byPath(a, b) {
  const [one, other] = [a.split("/"), b.split("/")],
    at = one.findIndex((name, i) => name !== other[i]);
  if (at < 0) return one.length - other.length;
  return other[at] === undefined ? 1 : byName(one[at], other[at]);
}
// Of two names, capitals aside. Two that read the same, like "a1" and "a01", still have an order, or their folders' files would mix.
export function byName(a, b) {
  const [one, other] = [a, b].map((name) => name.toLowerCase().match(/\d+|\D+/g) ?? []);
  for (let i = 0; i < Math.min(one.length, other.length); i++) {
    const [x, y] = [one[i], other[i]],
      numbers = /^\d/.test(x) && /^\d/.test(y),
      apart = numbers ? Number(x) - Number(y) : x < y ? -1 : x > y ? 1 : 0;
    if (apart) return apart;
  }
  return one.length - other.length || (a < b ? -1 : a > b ? 1 : 0);
}
