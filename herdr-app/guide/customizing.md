# A copy's own changes

What a copy of this repo can change without touching our files. A page of [Herdr's guide](../../docs/herdr-ui.md).

## Customizing

A copy of this repo, like the work fork, changes the panels in one file of its own, `herdr-app/custom.js`, and never in ours, so a
sync has nothing to clash with. This repo has no such file, and without it nothing is different. Commit it and run
`./install.sh`: the installer copies what it says into each panel, and a `WARN` line names anything it couldn't use, with the line
number when the file itself is broken. What it couldn't use is left out, and the rest still counts. With
a file that can't be read at all, or a pattern Herdr can't read, the panels stay as they are here.

```js
export default {
  // A kind of doc of your own, found by a word in its title, file or folder name. It's looked for before ours.
  kinds: [{ name: "Runbook", color: "lime", when: /runbook/i }],
  // Sections you don't want.
  hide: { sidebar: ["activity"], home: ["commits"] },
  // A panel of your own in the sidebar, by its folder's name.
  panels: [{ mod: "my-queue", at: "bottom", height: 160 }],
};
```

Every part can be left out. To change something:

- **A doc kind:** `kinds`. The colors are lime, green, yellow, purple, teal and gray, and lime is the one no kind of ours has. `many` is its plural where an s isn't enough.
- **A section you don't want:** `hide`. In the sidebar: `cloud`, `reviews`, `prs` (your pull requests), `pushes` (failed pushes), `folder`
  (not pushed yet), `activity`. On Home: `home` of
  `HIDES` in `custom.mjs` has the names, like `asked` (your requests) or `loose` (work with no agent). What needs you and the agents always show, and Spaces once there are two or another computer.
- **A panel of your own:** a folder `herdr-app/mods/<name>` with a `main.js` and a `mod.json` of `{ "place": "none" }`, then its name
  in `panels`. A name that doesn't start with `tc-` never meets one of ours. It can import from `./shared/` as ours do, so
  it looks like the rest, and it's hidden while the sidebar is folded.
  With Pane gaps on, put what it draws in `sidePanel` from `./shared/frame.js`, at its `y` in the window, and it's part of the sidebar's raised panel; without, it goes from edge to edge.
- **Colors:** a theme file of its own in `herdr-app/themes`, picked under Settings > Look. The search offers only the ones this repo has.
- **What a month may cost:** `herdr-app do "tc-docs.budget=300 month"`, kept on each computer.
- **Where pages open:** Page position, in the ⋯ at a page's top right, kept on each computer.

Anything else is a change to our code, so it's better made here and synced (`docs/upstream.md`). `custom.mjs` reads the file, and
its test holds the names above to the ones the panels have.
