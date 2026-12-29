// What you typed and replaced, at every save Herdr can stop (stopped-saves.mjs). The longer ones are in stopped-saves-later.test.mjs.
import { stopsSaves } from "./stopped-saves.mjs";

await stopsSaves((isLonger) => !isLonger);
