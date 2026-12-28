// What the Kitchen sink's copy of our code gets as "gpui-kit" (kitchen-sink.mjs writes that in): Herdr's own, with icons that say where they are, and
// views that stay in the made-up world they were made in (sink-world.js).
import * as kit from "gpui-kit";
import { made, quiet, starts, within, world } from "./sink-world.js";
import { ink, inkOf } from "./ink.js";
export * from "gpui-kit";
export { drawsIcon as image, drawsSvg as svg } from "./ink.js";

export class View extends kit.View {
  constructor(...given) {
    super(...given);
    made(this);
    const its = world.now,
      at = ink.at;
    for (const name of ["init", "render"]) {
      const own = this[name];
      if (!own) continue;
      this[name] = (...more) =>
        within(its, () => {
          if (name === "init") starts(this, more[0]);
          const isDraw = name === "render";
          if (isDraw) (its.draws++, its.cuts.add(this));
          const was = ink.at;
          ink.at = at; // Or two pages would have the same names for what's in them.
          try {
            const draw = () =>
                own.call(this, ...more.map((one) => (typeof one?.notify === "function" ? quiet(one, its) : one))),
              drawn = isDraw && its.isPage ? inkOf(its, this, draw) : draw();
            if (isDraw) its.cuts.delete(this);
            if (isDraw && drawn && typeof drawn === "object") drawn.view = this; // What it's in is known by the view (upOf in ink.js).
            return drawn;
          } catch (error) {
            its.cuts.delete(this);
            its.failed?.(error);
            throw error;
          } finally {
            ink.at = was;
          }
        });
    }
  }
}
