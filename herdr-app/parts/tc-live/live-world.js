// What the live parts get as "herdr" (../../mock.mjs writes that in): Herdr's own look and pointer, and nothing else of it. They say only what
// the Kitchen sink's list gives them, so one that would start a program, tell a session or go somewhere does nothing.
// It has the names that list takes from sink-world.js too, which gives a photo its made-up clock. Here the clock is the real one.

import * as herdr from "herdr";
export * from "herdr";

const held = new Map(),
  none = () => {},
  never = () => new Promise(none),
  empty = () => [];
export const shared = (key) => held.get(key) ?? null,
  setShared = (key, value) => void held.set(key, value);
shared.isItself = true; // Not a copy of it (one-read.js).
export const spaces = empty,
  panes = empty,
  terminals = empty,
  agents = empty,
  machines = empty,
  commands = empty,
  focused = () => null,
  props = () => ({}),
  updates = () => ({ app: {} }),
  checking = () => false,
  window = () => herdr.window();
export const run = none,
  notify = none,
  closeOverlay = none,
  setWindowTitle = none,
  exec = never,
  hc = never,
  readTextFile = never,
  writeTextFile = never,
  nextCommand = never,
  watchFolder = () => ({ cancel: none });

// There's one world, and a part is always in it.
export const world = { now: { isPage: false } },
  base = world.now,
  within = (_world, does) => does(),
  worldOf = (given) => ({ ...given });
export const READ_ROUNDS = 0;
