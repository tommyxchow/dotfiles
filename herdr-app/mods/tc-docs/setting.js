// A choice from Settings > Look, changed from the page itself. Herdr keeps both in one place, the
// shown layout's part of settings.json, and applies a save at once, so either one shows in the other.

import { appHome, readTextFile, writeTextFile, shared, notify } from "herdr";

export const choose = (name, value, label) => chooseAll({ [name]: value }, label);
// Several at once are one save, so the page is never drawn with half of them.
export async function chooseAll(choices, label) {
  const path = `${appHome()}/settings.json`;
  try {
    const was = await readTextFile(path), all = JSON.parse(was ?? "{}"), layout = shared("layout");
    all.layouts = { ...all.layouts, [layout]: { ...all.layouts?.[layout], ...choices } };
    // It saves only over what was just read, so a change made meanwhile isn't lost.
    await writeTextFile(path, `${JSON.stringify(all, null, 2)}\n`, was);
  } catch (e) { notify({ title: `Couldn't change the ${label}`, body: String(e?.message ?? e), level: "error" }); }
}
