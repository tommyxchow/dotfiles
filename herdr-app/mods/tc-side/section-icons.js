// The icon of each of the sidebar's sections, by its id. Each is the one the same thing has elsewhere in Herdr, taken from there where it's
// kept, so the two can't come apart. Your own pull requests are the exception: theirs is the reviews' too,
// right above them, so they have the sign for what you've sent out.

import { KINDS } from "./shared/activity.js";
import { CLOUD_ICON } from "./shared/cloud-row.js";
import { PAGES } from "./shared/pages.js";
import { REVIEW_ICON } from "./shared/review-card.js";
import { stateOf } from "./pipeline.js";

const by = (list, id) => list.find((one) => one.id === id).icon;
export const SECTION_ICONS = {
  inbox: "mods/tc-side/tray.svg",
  decided: by(KINDS, "decided"),
  reads: "mods/tc-changes/book-open.svg",
  spaces: "mods/tc-docs/layers.svg",
  agents: by(PAGES, "agents"),
  cloud: CLOUD_ICON,
  reviews: REVIEW_ICON,
  prs: "mods/tc-side/paper-plane.svg",
  pushes: stateOf("failed").icon,
  folder: stateOf("push").icon,
  activity: by(PAGES, "activity"),
  hills: "mods/tc-side/mountains.svg",
};
