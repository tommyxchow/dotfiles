// The repos whose pull requests you've put away, by a right click on one, for one that's paused or done with. The list is a file you or a
// session can write as well: ~/.local/state/herdr-hidden-repos.json, a plain list of names, each as short as tells it from the rest:
//   ["billing", "me/old-shop", "github.example.com/team/site"]
// A session that starts in one doesn't bring it back. Its own work is still on its row, and what stays away is every other pull request.

import { appHome, home, notify, readTextFile, writeTextFile } from "herdr";
import { read, write } from "./one-read.js";

const HIDDEN = "tc.repos.hidden";
const warn = (err) => (console.log(`hidden repos: ${err?.message ?? err}`), null);
const slashed = (path) => path.replace(/\\/g, "/");
// A window of its own, as for a picture, has one of its own.
export const hiddenFile = () => {
  const [own, app] = [home(), appHome()].map(slashed);
  return `${app === `${own}/.config/herdr-app` ? `${own}/.local/state` : app}/herdr-hidden-repos.json`;
};

const plain = (repo) =>
  slashed(repo)
    .trim()
    .replace(/[/]?\.git$/, "")
    .replace(/^[/]+|[/]+$/g, "");
export const hiddenRepos = () => read(HIDDEN) ?? [];
// `repo` is as the badge script names one, like "github.com/me/shop".
export const isHidden = (repo) => {
  const path = `/${plain(repo).toLowerCase()}`;
  return hiddenRepos().some((one) => path.endsWith(`/${plain(one).toLowerCase()}`));
};
// What a person calls it, and what it's kept as: "shop" and "me/shop".
export const repoName = (repo) => plain(repo).split("/").at(-1);
const kept = (repo) => plain(repo).split("/").slice(-2).join("/");

// { list, text }, where `text` is the file as it is. Null for one that isn't such a list, which stays as it is.
async function inFile() {
  const text = await readTextFile(hiddenFile());
  if (text == null) return { list: [], text: null };
  try {
    // Some Windows programs start a file with a mark of their own, and one with nothing in it is an empty list.
    const list = JSON.parse(text.replace(/^\uFEFF/, "").trim() || "[]");
    if (Array.isArray(list)) return { list: list.filter((one) => typeof one === "string" && plain(one)), text };
  } catch {}
  return warn(`${hiddenFile()} isn't a list of names`);
}
// Every panel goes by the last list that could be read. Says whether it changed.
function hears(list) {
  if (JSON.stringify(list) === JSON.stringify(hiddenRepos())) return false;
  write(HIDDEN, list);
  return true;
}
export async function readHidden() {
  if (asked().length) return false; // The file doesn't have those yet.
  const now = await inFile().catch(warn);
  return now && !asked().length ? hears(now.list) : false;
}

// A menu picks one, and what a menu starts ends as it closes. So a press changes the list at once, and the sidebar, which is always there,
// puts it in the file (pipeline.js).
const ASKED = "tc.repos.asked";
const asked = () => read(ASKED) ?? [];
const change = (list, { name, hides }) => [...list.filter((one) => one !== name), ...(hides ? [name] : [])];
function ask(one) {
  const was = hiddenRepos();
  write(ASKED, [...asked(), { ...one, was }]);
  hears(change(was, one));
}
export const hideRepo = (repo) => ask({ name: kept(repo), hides: true });
export const showRepo = (name) => ask({ name, hides: false });

let saving = false;
// A session can write the file between the read and the write, and then it's read again. With no way to save it, the list is the file's again.
export async function saveHidden() {
  if (saving) return;
  saving = true;
  try {
    for (let tries = 0, all = asked(); all.length; all = asked()) {
      let now = null,
        isSaved = false;
      try {
        now = await inFile();
        if (now) {
          now = { list: all.reduce(change, now.list), text: now.text };
          await writeTextFile(hiddenFile(), `${JSON.stringify(now.list, null, 2)}\n`, now.text);
          isSaved = true;
        }
      } catch (err) {
        if (!tries++) continue;
        warn(err);
      }
      write(ASKED, asked().slice(all.length));
      tries = 0;
      if (isSaved) continue;
      hears((await inFile().catch(warn))?.list ?? all[0].was);
      notify({
        title: `Couldn't ${all.at(-1).hides ? "hide" : "show"} ${repoName(all.at(-1).name)}'s pull requests`,
        body: `${hiddenFile()} can't be read or saved.`,
        level: "error",
      });
    }
  } finally {
    saving = false;
  }
}
export const isUnsaved = () => !saving && asked().length > 0;
