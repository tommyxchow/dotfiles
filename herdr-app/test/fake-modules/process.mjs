// Fake "process", with which a panel starts a program in Windows itself while "This computer" is a Linux (shared/where.js).
import { host } from "./herdr.mjs";

export const run = (...args) => host.state.run(...args);
