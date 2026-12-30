// The pictures questions are about, copied to where Herdr can draw them, in the size a view shows them at. The Inbox has a small one under
// a question's words (tc-side/ask-picture.js) and Home one as wide as its card (tc-docs/question-pictures.js), each with a folder of its own,
// since a copier starts by emptying its folder.

import { appHome } from "herdr";
import * as fs from "fs/promises";
import { forTheme, sizeOf } from "./doc-images.js";
import { SLOW } from "./skeleton.js";
import { unlessCut } from "./unless-cut.js";
import { helperOnPc } from "./where.js";

const LIMIT_MS = 20_000, // For all the smaller copies of one look, which take about a second.
  CUT_MS = LIMIT_MS + 5000; // When Herdr has ended that on the way.

export class AskCopies {
  // `copies` is that folder's name, `copy` its copier, made once for the whole mod, or a second page would empty what the first one draws, and
  // { high, wide } the most a smaller copy is: twice what's drawn, for a screen with twice the pixels.
  constructor(copies, copy, { high, wide }) {
    this.copies = copies;
    this.copy = copy;
    this.most = { high, wide };
    // A picture's file -> { path, light, size, at }, with `gone` for one that isn't there or can't be drawn, and `reads` while it's read.
    this.known = new Map();
  }
  isGone(picture) {
    return Boolean(this.known.get(picture?.file)?.gone);
  }
  // In this theme, or undefined while it was never read.
  of(picture, t) {
    return forTheme(this.known.get(picture?.file), t);
  }

  // Each in a copy small enough to draw well (small-picture.mjs). One that has none is drawn as it is.
  async shrink(found) {
    if (!found.length) return;
    const home = appHome().replace(/\\/g, "/"),
      { copies, most } = this,
      jobs = [],
      has = async () => new Set(await fs.readdir(`${home}/${copies}`)),
      before = await has();
    for (const one of found) {
      const scale = Math.min(most.high / one.size.height, most.wide / one.size.width);
      if (scale >= 1) continue;
      one.small = one.path
        .split("/")
        .at(-1)
        .replace(/\.\w+$/, "-small.png");
      if (!before.has(one.small))
        jobs.push({
          from: `${home}/${one.path}`,
          to: `${home}/${copies}/${one.small}`,
          width: Math.max(1, Math.round(one.size.width * scale)),
          height: Math.max(1, Math.round(one.size.height * scale)),
        });
    }
    if (jobs.length) {
      const { stderr } = await helperOnPc("tc-side/small-picture.mjs", [JSON.stringify(jobs)], {
        timeout: LIMIT_MS,
      });
      if (stderr?.trim()) console.log(`${copies}: ${stderr.trim()}`);
    }
    const now = await has();
    for (const one of found) if (now.has(one.small)) one.path = `${copies}/${one.small}`;
  }

  // Reads those of `asks`, each { picture, again }, that aren't here yet, so a question that opens has its own at once. It's read again once
  // its doc was saved, while it isn't there yet, and for one with `again`, since it can be drawn again under the same name.
  ready(asks, cx) {
    const fresh = asks
      .filter(({ picture, again }) => {
        const one = this.known.get(picture?.file);
        return picture && !one?.reads && (again || one?.at !== picture.at || !one.path || one.gone);
      })
      .map(({ picture }) => picture);
    if (!fresh.length) return;
    for (const { file, at } of fresh)
      this.known.set(file, { size: sizeOf(file), ...this.known.get(file), at, reads: true });
    cx.spawn(async (cx) => {
      void cx.sleep(SLOW).then(() => {
        const late = fresh.filter(({ file }) => this.known.get(file)?.reads && !this.known.get(file).path);
        for (const { file } of late) this.known.set(file, { ...this.known.get(file), slow: true });
        if (late.length) this.came(cx);
      });
      const found = await Promise.all(
        fresh.map(async ({ file }) => ({
          size: null,
          ...(await unlessCut(
            cx,
            this.copy(file, file, (ms) => cx.sleep(ms)),
            CUT_MS,
          ).catch(() => null)),
        })),
      );
      // How big each is, before the smaller copies are made, which take a while.
      const sized = fresh.filter(({ file }, i) => {
        const { path, size } = found[i],
          was = this.known.get(file);
        if (!path || !size || was.path || (was.size?.width === size.width && was.size.height === size.height))
          return false;
        this.known.set(file, { ...was, size });
        return true;
      });
      if (sized.length) this.came(cx);
      const lights = found.filter(({ light }) => light).map((of) => ({ of, path: of.light, size: of.size }));
      await unlessCut(cx, this.shrink([...found.filter(({ path, size }) => path && size), ...lights]), CUT_MS).catch(
        (e) => console.log(`${this.copies}: no smaller pictures: ${e?.message ?? e}`),
      );
      for (const { of, path } of lights) of.light = path;
      const was = fresh.map(({ file }) => this.known.get(file));
      const isGone = ({ path, size }) => !(path && size);
      fresh.forEach(({ file, at }, i) => this.known.set(file, { ...found[i], at, gone: isGone(found[i]) }));
      const isNew = (one, i) =>
        one.path !== was[i].path || one.light !== was[i].light || isGone(one) !== Boolean(was[i].gone);
      if (found.some(isNew)) this.came(cx);
    });
  }
  came(cx) {
    cx.notify();
  }
}
