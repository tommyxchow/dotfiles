// What Herdr or a mod's notify() says, on its way from the toast Herdr opens for it (tc-notice) to the row of tabs, which draws it
// (mods/tc-tabs/strip-notice.js). Newest last. Held for as long as our panels run, since one from before a restart is no news.

import { wake } from "./tell.js";

export const NOTICES = "tc.notices";
const all = (globalThis.tcNotices ??= { list: [], n: 0 });

export const notices = () => all.list;
// The same one said again, like a second press on what still can't be done, takes the place of the first.
export function addNotice(notice) {
  const same = ({ title, body }) => title === notice.title && body === notice.body;
  all.list = [...all.list.filter((one) => !same(one)), { id: ++all.n, ...notice }];
  wake(NOTICES);
}
export function dropNotice(id) {
  all.list = all.list.filter((one) => one.id !== id);
}
