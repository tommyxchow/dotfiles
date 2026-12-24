// Whose a doc or a question is, for the Inbox's rows and cards. No Herdr imports, so Node can test it.

import { taskOf } from "./docs-page.js";
import { PLAN_LABEL, labelPath } from "./plan-file.js";
import { nameOf } from "./titles.js";

// As { name, address, app }: the session that asked, else a live one that calls the doc its plan, else the doc's own task
// folder. A name is the same in any case, since a ticket's folder is ABC-123 and its session abc-123. `live` is the running agents, and one on another computer has its name before a / in its address.
export function ownerOf(path, who, address, live, home) {
  const same = (label) => path && label?.replaceAll("\\", "/").toLowerCase() === path.toLowerCase();
  const said = address && live.find((k) => k.address === address);
  const plan = !who && live.find((k) => !k.address.includes("/") && same(labelPath(k.labels?.[PLAN_LABEL], home)));
  const name = who || (plan ? nameOf(plan) : "") || (path ? taskOf(path, home) : "") || "",
    its = said || plan || live.find((k) => name && nameOf(k)?.toLowerCase() === name.toLowerCase());
  return { name, address: its?.address ?? null, app: its?.program ?? null };
}
