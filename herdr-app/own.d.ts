// What Herdr's own type files leave open or leave out, for the type check (docs/mods.md, "The type check").
// Nothing here runs, and Herdr never sees it.

import "herdr";
import "gpui-kit";

declare global {
  // Herdr takes no other kind of color than "#rrggbb" or "#rrggbbaa".
  type Color = `#${string}`;
  // How long something moves, in ms, and how.
  type Transition = import("gpui-kit").TransitionPolicy;
  // The theme's colors by name.
  type Theme = Record<string, Color>;
  // The same as a view draws with it.
  type Drawn = Theme & { motion: import("./shared/motion.js").Motion };
  var performance: { now(): number };
}

declare module "gpui-kit" {
  interface Context {
    // Herdr's file writes it as `new(...)`, which TypeScript reads as a constructor and not as a method of that name.
    "new"(Class: ViewClass, props?: import("gpui-shell").Props): Entity;
  }
}

declare module "gpui-shell" {
  // Herdr's file takes these from its Point in a way TypeScript leaves out.
  interface ElementBounds {
    x: number;
    y: number;
  }
}

declare module "herdr" {
  // Its values are always colors.
  export function theme(): Theme;
  // Of what's in settings.json, what we read.
  export function settings(): {
    dark?: boolean;
    font_family?: string;
    ui_font_family?: string;
    font_size: number;
    font_weight?: number;
    terminal_cell_width?: number;
    sounds?: { enabled?: boolean };
    terminal_line_height?: number;
    wsl?: string | null;
    zoom?: number;
  };
  // Of a layout, what we read. `traffic_lights` is where macOS's three buttons are.
  export function layout(): { traffic_lights?: [number, number] } | null;

  // What our panels keep in Herdr's shared state, by its key. The comment at each key's own constant says more.
  interface Kept {
    [from: `${string}.tabFrom`]: Partial<Shown> & Place & { at: number };
    [comments: `comments:${string}`]: Pending[];
    [fit: `["spaces.fit",${string}`]: { cap?: number };
    "tc-changes.back": { pinned: string | null; location: Place | null; path: string; revealed: boolean; at: number };
    "tc-changes.handoff": Shown & {
      pinned: string | null;
      location: Place | null;
      view: string;
      open: string | null;
      revealed: boolean;
      at: number;
    };
    "tc-changes.lists": string[];
    "tc-files.open": {
      root: string;
      path: string;
      line: number | null;
      from: "link" | "changes";
      at: number;
      press?: number | null;
      pinned?: string | null;
      location?: Place;
      section?: string | null;
      tab?: { pane: string; panel: { hidden: boolean; active: string } } | null;
      revealed?: boolean;
    };
    "tc.asks.did": Record<number, Checking>;
    "tc.changes.sending": Record<string, number>;
    layout: string;
    "space.colors": Record<string, string>;
    "new-menu.agents": Record<string, { name: string; command: string }[]>;
    "workspace.panels": string[];
    "tc.changed.seen": (string | { key: string; until: number })[];
    "tc.side.holding": string;
    "tc.reads.waved": { path: string; at: number };
    "tc.docs.away": { is: string; at: number };
    "tc.docs.here": { path: string; title: string; section: string | null; at: string };
    "tc.docs.font": { font?: string; serif?: string; from?: string };
    "tc.docs.list": DocSaid[];
    "tc.docs.needs": DocSaid[];
    "tc.docs.open": { at: number };
    "tc.docs.opens-in": string;
    "tc.docs.who": number;
    "tc.send.both": Record<string, { at: number; why?: string; until?: number }>;
    "tc.send.drafts": Record<string, number>;
    "tc.wide": Record<string, boolean>;
    // Who writes the report on a pull request now, by its address: since when, the session once it's known, what was there before, why it failed, and when it was last seen waiting for you.
    "tc.changes.reports": Record<string, { at: number; to: string | null; had: string | null; why?: string; held?: number }>;
    "tc.words.typed": {
      box: string;
      id: string;
      key: string | null;
      words: string;
      had: string;
      tried?: { as: string; had: string }[];
      read: unknown;
      ask: unknown;
      at: number;
    }[];
  }
  // A request you did your part of, and who was told to check it (tc-side/did.js).
  interface Checking {
    did: number;
    to: string;
    who: string;
    words: string;
    began: number;
    last: number;
    until: number;
    left: boolean;
    sent: boolean;
    unsure?: boolean;
  }
  // A folder, the machine it's on and the session there.
  interface Place {
    cwd: string;
    on: string | null;
    target?: string;
  }
  // What Changes shows of one.
  interface Shown {
    compare: string | null;
    commit: string | null;
    path?: string;
    line?: number | null;
  }
  // A comment on a diff that's yet to be sent, and with `goes` on its way. One still being written has `words`, and those of an `edit`.
  interface Pending {
    id: string;
    text?: string;
    words?: string;
    on?: unknown;
    edit?: { id: string; text: string };
    label?: string;
    marks?: string[];
    pull?: string;
    went?: string;
    goes?: { text: string; at: number; to?: { label: string; address: string } };
  }
  interface DocSaid {
    path: string;
    title: string;
    at: number;
    asked?: number;
    ask?: string;
    says?: string;
  }
  export function shared<Key extends keyof Kept>(key: Key): Kept[Key] | null;
  // The same as one-read.js gives it, with the way Herdr itself has it for any other key.
  export type Shared = {
    <Key extends keyof Kept>(key: Key): Kept[Key] | null;
    (key: string): unknown;
  };
  // Set where `shared` hands out the value itself and no copy of it (one-read.js).
  export namespace shared {
    let isItself: boolean | undefined;
  }
}
