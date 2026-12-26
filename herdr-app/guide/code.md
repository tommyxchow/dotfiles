# The panels' code

Where a program runs, what Herdr tells a mod, counting use, the copies of Herdr's own mods and the type check. A page of [Herdr's guide](../../docs/herdr-ui.md).

## Programs and files

- **A program or a file goes through `shared/where.js`, never through `exec("node", …)` or the `process` module.** "This computer" can be
  a Linux inside Windows (`wsl` in Herdr's settings), which can't start a script by its path in Windows. `helper` runs one of our scripts
  where the sessions are, or on another machine with `on`, and `onPc` runs what's about the screen, the clipboard or the whole PC in Windows.
  Herdr's `process.run` shows a console window for a moment, so `onPc` starts everything through `tc-side/on-pc.jscript`, which has none.
  `test/new-windows.ps1` counts the windows a start shows.
  `watchFolder` is there too, since Windows is told nothing of a change in a Linux and Herdr's own then waits forever. Give each loop
  an object of its own as `mine`, which remembers when it last looked.

## What Herdr tells a mod

- **Herdr says an element's size only when it changes**, and it remembers an element by its id through a reload, so a mod that
  just loaded hears nothing about one that's as tall as before. Ask through `sized` in `tc-side/parts.js`, which is new with each load.
- **A reload keeps what Herdr knew of an element with the same id**, so `on_size_change` stays quiet for one
  that's still as tall. A page that needs every size again puts something new in its id.
- `on_window_mouse_up` runs before the same release reaches the control under the pointer, so clear a remembered press there from a 1ms timer, or no click arrives. The Node tests can't show the order: click it in a private window.

## Counting use, and Herdr's own mods

- **What Tommy uses is counted by `shared/use-count.js`**, which `tc-tabs` loads for every panel, and `node herdr-app/used.mjs` prints the list
  (`off` and `on` switch it). It listens where Herdr's elements take `on_click`, `on_mouse_down` and `id`, on the prototype they all share, so a new button
  needs only a line in `shared/part-names.js`, and a test fails until it has one. Only names from that file are ever saved, never an id, since an id can have a path or
  a title in it. A command, like `herdr-app do`, never counts, so neither does a shortcut. A private window counts only after `tc-tabs.count=try`, into its own folder.
  A virtual list tells only itself of a press, so its handler calls `pressed` from `shared/counted.js`. Time on a page stops 3 minutes after the last press, scroll or pointer move, and what you type or scroll in a session isn't seen, so that time comes out short.
- **The other `herdr-app/mods` are Apache-2.0 copies of Herdr's own mods.** Keep each
  header's list of what tc changed current, since it is the license's notice
  and what resync diffs against. A badge change goes in
  `herdr-app/badge.mjs`, which `tc-side`'s spaces list and its agents' work run.

## What ends the whole window

Three faults in Herdr 0.1.21's script engine close the window without a word, where a mistake in a panel should only lay an error over it.
The first two show in a second with `herdr-app check` on a small panel, which ends with code 127 (2026-12-26). Terminals live on.

- **Calls more than about 250 deep, or 95 where each goes by `.call` or `.apply`.** Herdr lets the engine use 1MB of stack, which is all a
  Windows program has, so "too much recursion" never comes. Six of the eight crashes of 12/20 to 12/24 were this, all in private windows. So
  what goes over nested data has a limit of its own, as `treeRows` in `mods/tc-files/main.js` has, and what goes around a function of Herdr's
  keeps the first one on `globalThis` and goes around that, as `shared/use-count.js` does, since every load of every panel comes by there.
- **A function made inside an `async` one that waits,** kept in a list that outlives it and on the very object it waits for, as in
  [Herdr's issue 1703](https://github.com/herdrdev/herdr-app/issues/1703). The next clearing of memory ends the window. Make the function in
  a plain method and hand it over. None of ours had that shape on 2026-12-26. The part on it can go once Herdr has quickjs-ng 0.16.
- **Anything the engine lost count of, once Herdr swaps the engine for a new one.** As it drops the old one it checks that nothing is left, and
  ends the window if something is (code 0xc0000409 in `ucrtbase.dll`, and [Herdr's issue 2007](https://github.com/herdrdev/herdr-app/issues/2007)). It swaps at an install once
  the memory is three quarters full, so the fault can be hours older than the end. What lost count on 2026-12-26 was `map.values().filter(…)` on Home:
  `filter` and `find` on an iterator never free what they turn down, while the same on a list do. `shared/fresh-engine.js` puts sound ones in their
  place for every panel, and an engine that hasn't had them from its start is never swapped on purpose. `try.sh down` says so loudly when a private window crashed as it closed: take
  that as a bug in the panels, since the real window ends the same way. To find such a loss, hold what's made only through a `WeakRef` in a small panel, and
  count what `deref()` still finds.

## The type check

**`.github/type-check.sh` checks the code of every panel and `shared/` against each other and against Herdr**, in under a second. It finds a name nobody has, an
option left out that has no default, an argument left out of one of Herdr's functions, words compared with a number. An argument left out of one of our own passes,
since plain JavaScript lets any be, unless `@param` says what it takes. `run-tests.sh changed` and GitHub run it too, and every file is clean, so an error is new, or came with an
update of Herdr.

- **Herdr's types come from the Herdr that's installed**, written again each time, into `herdr-app/types/`, which git ignores. With none installed it's the
  newest release, on Linux only. Where that one finds errors and is newer than `cloned_from.version` in our `mod.json`s, GitHub checks against that version too, and
  only warns when it has none: they came with the release. An installed Herdr's errors always fail. What those types leave out or get wrong is in `herdr-app/own.d.ts`, and so is what each key of the shared state holds.
  To look something up, the installed ones are at `~/.config/herdr-app/gpui-kit.d.ts`, what a page draws with, and `herdr.d.ts` beside it, what it asks of the app, so never search the disk for them. Where Herdr isn't installed, as in a cloud session, `.github/type-check.sh types` writes the first to `herdr-app/types/`.
- **A class says what it holds in its constructor**, one plain line each, also for what only comes later: `this.dayFacts = undefined; // Made with the first draw.`
  `Object.assign(this, { … })` hides it from the check. `undefined` is what an unset one was anyway, while `null` can differ, since a default only stands in for
  `undefined`. Don't declare it as a class field: that runs after the parent's constructor and wipes what it set.
- **Types are JSDoc, where the check can't work it out**: `/** @type {Map<string, number>} */` over a line, or before one parameter. An option that can be left
  out has a default in the braces, `{ note = "", clear = null }`, and a default callback names what it's given: `moved = (_cx) => {}`.
- **Never quiet an error** with `any`, a cast or a comment that ignores it. Each is a mistake, or something the code doesn't say yet.
- **A new panel goes in `rootDirs` of `herdr-app/tsconfig.json`**, or its `./shared/` isn't found.
- `parts/tc-parts` isn't checked, since its imports are of folders it only has while its pictures are taken. Tests and scripts (`.mjs`) aren't either.
