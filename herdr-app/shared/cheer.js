// The friendly line under "Nothing needs you", by the time of day. Add, cut or reword one here and nowhere else. Each
// has to be true whatever else is on the page, so none says there's nothing left to read or that every agent is done.

import { read } from "./one-read.js";
import { MARKS } from "./work-states.js";

export const LINES = {
  morning: ["Good morning. No rush on anything.", "Morning. The day's all yours.", "Coffee first, then whatever you want.", "A quiet start to the day.", "Good morning. Pick something fun to build."],
  afternoon: ["All quiet this afternoon.", "Good time for a walk.", "Probably snack time.", "The afternoon's all yours.", "Nice time to start something new."],
  evening: ["Good evening. Take it easy.", "Go enjoy dinner.", "A quiet evening, for once.", "The evening's all yours.", "Good time to call it a day."],
  night: ["Still up? It can all wait until morning.", "Go get some sleep.", "Late one tonight, huh?", "Quiet night. Enjoy it.", "Sleep well, whenever you get there."],
};
// The hour each part starts at. Before the first it's still last night.
const STARTS = [[5, "morning"], [12, "afternoon"], [17, "evening"], [22, "night"]];
export const partOf = (hour) => STARTS.findLast(([from]) => hour >= from)?.[1] ?? "night";

// One line holds for the whole part of a day, so it never changes while you look at it, and the next day has the next
// one, so none comes back until the rest have had a turn. Midnight doesn't change a night's.
export function cheerAt(now) {
  const at = new Date(now), part = partOf(at.getHours());
  if (at.getHours() < STARTS[0][0]) at.setDate(at.getDate() - 1);
  const day = Math.round(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / 86400000), lines = LINES[part];
  return lines[(day + STARTS.findIndex(([, name]) => name === part)) % lines.length];
}

// "" while an agent's work has gone wrong, since that's no time to be cute. The sidebar keeps these marks whatever is on screen.
export const cheer = (now = Date.now()) => (Object.values(read(MARKS) ?? {}).includes("wrong") ? "" : cheerAt(now));
