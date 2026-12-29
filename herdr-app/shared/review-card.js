// A teammate's pull request that waits for your review, the same in the sidebar (tc-side) and on Home (tc-docs): what
// the list is called, what a row says, and the card with the rest of it.
//
// A review is plain data (tc-side/reviews.js): { id, title, name, number, url, repo, by, added, removed, files, mine, team,
// asked, ci }, where `name` is the title without its "feat(x):" and `ci` is { icon, hue, says }, or null with no CI.

import { svg } from "gpui-kit";
import { agentCard, hueIn } from "./agent-card.js";
import { count, duration, thousands } from "./format.js";
import { ICON } from "./look.js";
import { changeIn, pullMark } from "./titles.js";
import { iconButton } from "./buttons.js";
import { read, write } from "./one-read.js";

export const REVIEWS = { id: "reviews", name: "To review", says: "Pull requests waiting for your review" };
export const REVIEW_ICON = "mods/tc-docs/eye.svg"; // Leave the pull request mark to rows with no change kind.
export const NOTICE_ICON = "mods/tc-search/info.svg";
export const SIGNED_OUT = "Signed out of a GitHub server";
const DISMISSED = "tc.reviews.dismissed";
export const dismissedAt = () => read(DISMISSED) ?? 0;
// Dismiss only what was on screen. A later sign-out can already be waiting under the pointer.
export const dismissSignOut = (t, notice, signOut) =>
  notice === SIGNED_OUT
    ? [
        iconButton(
          "github-notice-dismiss",
          "mods/tc-docs/x.svg",
          true,
          t,
          () => write(DISMISSED, Math.max(dismissedAt(), signOut)),
          "Dismiss",
        ),
      ]
    : [];

// "3 hours", or "your team, 3 hours" for one that anyone in a team of yours can take: all a row says beside the name, since
// those two are what tell you which to take first.
const waited = ({ asked }, now = Date.now()) => duration(now - asked, { words: true });
export const waitSays = (review, now) => `${review.mine ? "" : "your team, "}${waited(review, now)}`;
const askedOf = ({ mine, team }) => (mine ? "you" : (team ?? "your team"));

// "+310 −41 in 12 files". One that only moves files or adds pictures has no lines.
const size = ({ added, removed, files }) =>
  added || removed
    ? {
        counts: { added: added ? `+${thousands(added)}` : null, removed: removed ? `−${thousands(removed)}` : null },
        says: `in ${count(files, "file")}`,
      }
    : { says: count(files, "file") };

export function reviewCard(t, review) {
  const { id, name, number, repo, by, ci } = review,
    kind = changeIn(review.title)?.says;
  return agentCard(t, {
    id,
    name,
    icon: svg(pullMark(review)).size(ICON).flex_none().text_color(t.muted),
    note: [[kind, `#${number} in ${repo}`].filter(Boolean).join(", "), by && `by ${by}`].filter(Boolean).join(" "),
    work: [
      { icon: "mods/tc-docs/diff.svg", color: t.muted, ...size(review) },
      ci && { icon: ci.icon, color: hueIn(t, ci.hue), says: ci.says },
      { icon: "mods/tc-docs/history.svg", color: t.muted, says: `Asked ${askedOf(review)} ${waited(review)} ago` },
      review.why && { icon: NOTICE_ICON, color: t.muted, says: review.why },
    ].filter(Boolean),
  });
}
