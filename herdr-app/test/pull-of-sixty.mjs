// A made-up pull request of 61 files in four parts, for the tests of Focus and to try it by hand: { before, after, description }, where the
// first two are { path: text } of the files it changes, null for one that isn't there on that side.

const each = (count, line) => Array.from({ length: count }, (_, i) => line(i + 1)).join("\n");
const filler = (name, count) => each(count, (i) => `export const ${name}${i} = ${i * 7};`);

const merge = [
  `import { byNewest } from "./order";
import type { Chat, Message } from "../types";

// Two chats with the same person are one, and each message is kept once.
export function mergeChats(older: Chat, newer: Chat): Chat {
  const kept = new Map<string, Message>();
  for (const message of older.messages) kept.set(message.id, message);
  for (const message of newer.messages) kept.set(message.id, message);
  return { ...newer, messages: [...kept.values()] };
}

${filler("mergeStep", 24)}

export function nameOf(chat: Chat) {
  return chat.name;
}
`,
  `import { byNewest } from "./order";
import type { Chat, Message } from "../types";

// Two chats with the same person are one, and each message is kept once. The copy that was edited last wins.
export function mergeChats(older: Chat, newer: Chat): Chat {
  const kept = new Map<string, Message>();
  for (const message of [...older.messages, ...newer.messages]) {
    const known = kept.get(message.id);
    if (!known || known.editedAt < message.editedAt) kept.set(message.id, message);
  }
  return { ...newer, mergedFrom: older.id, messages: [...kept.values()].sort(byNewest) };
}

${filler("mergeStep", 24)}

export function nameOf(chat: Chat) {
  return chat.name || chat.people.map((person) => person.name).join(", ");
}
`,
];
const store = [
  `import { mergeChats } from "./merge";

export class ChatStore {
  private chats = new Map();

  add(chat) {
    this.chats.set(chat.id, chat);
  }

${each(18, (i) => `  read${i}() {\n    return this.chats.size + ${i};\n  }`)}

  find(id) {
    return this.chats.get(id);
  }
}
`,
  `import { mergeChats } from "./merge";

export class ChatStore {
  private chats = new Map();
  private movedTo = new Map();

  add(chat) {
    const twin = this.twinOf(chat);
    if (!twin) return this.chats.set(chat.id, chat);
    const merged = mergeChats(twin, chat);
    this.movedTo.set(twin.id, merged.id);
    this.chats.delete(twin.id);
    this.chats.set(merged.id, merged);
  }

${each(18, (i) => `  read${i}() {\n    return this.chats.size + ${i};\n  }`)}

  // An old link to a chat that was merged goes to the one it's in now.
  find(id) {
    return this.chats.get(this.movedTo.get(id) ?? id);
  }
}
`,
];
const page = [
  `import { ChatStore } from "../chat/store";
import { useSocket } from "../net/socket";

export function ChatPage({ id }) {
  const chat = store.find(id);
  return <Messages of={chat} />;
}

${filler("pageStep", 26)}

export function Banner() {
  const { status } = useSocket();
  return status === "open" ? null : <p>You're offline</p>;
}
`,
  `import { ChatStore } from "../chat/store";
import { useSocket } from "../net/socket";

export function ChatPage({ id }) {
  const chat = store.find(id);
  return (
    <>
      {chat.mergedFrom && <MergedNote chat={chat} />}
      <Messages of={chat} />
    </>
  );
}

${filler("pageStep", 26)}

// After a reconnect it says how many messages came in, for a moment.
export function Banner() {
  const { status, reconnected, missed } = useSocket();
  if (reconnected) return <p>Back online, {missed} new messages</p>;
  return status === "open" ? null : <p>You're offline. What you write is sent once you're back.</p>;
}
`,
];
const socket = [
  `const WAIT = 1000;

export function connect(url, onMessage) {
  const socket = new WebSocket(url);
  socket.onmessage = onMessage;
  socket.onclose = () => setTimeout(() => connect(url, onMessage), WAIT);
  return socket;
}

${filler("socketStep", 20)}
`,
  `import { queue } from "./queue";

const WAIT = 1000,
  LONGEST = 30_000;

// Waits twice as long after each miss, and a little apart from everyone else, so a server that comes back isn't met by all at once.
export function waitFor(misses) {
  const wait = Math.min(LONGEST, WAIT * 2 ** misses);
  return wait / 2 + Math.random() * (wait / 2);
}

export function connect(url, onMessage, misses = 0) {
  const socket = new WebSocket(url);
  let opened = false;
  socket.onopen = () => {
    opened = true;
    queue.flush(socket);
  };
  socket.onmessage = onMessage;
  socket.onclose = () => setTimeout(() => connect(url, onMessage, opened ? 0 : misses + 1), waitFor(misses));
  return socket;
}

${filler("socketStep", 20)}
`,
];
const queue = `// What you write while offline, in order, until the server has it.
const waiting = [];

export const queue = {
  add(message) {
    waiting.push(message);
  },
  flush(socket) {
    while (waiting.length) socket.send(JSON.stringify(waiting.shift()));
  },
};
`;
const session = [
  `export function canRead(user, chat) {
  return chat.people.includes(user.id);
}

${filler("sessionStep", 12)}
`,
  `// A merged chat is only for those who could read both.
export function canRead(user, chat) {
  if (!chat.people.includes(user.id)) return false;
  return !chat.mergedFrom || chat.wasOpenTo.includes(user.id);
}

${filler("sessionStep", 12)}
`,
];
const settings = [
  `export const defaults = {
  theme: "dark",
};

${filler("settingStep", 10)}
`,
  `export const defaults = {
  theme: "dark",
  mergeChats: true,
};

${filler("settingStep", 10)}
`,
];
const throttle = [
  `export const LIMIT = 20;\n${filler("limitStep", 14)}\n`,
  `// Reconnecting sends what waited, which can be more than twenty at once.
export const LIMIT = 200;
${filler("limitStep", 14)}
`,
];

const before = {},
  after = {};
const add = (path, was, now) => {
  before[path] = was;
  after[path] = now;
};
add("src/chat/merge.ts", ...merge);
add("src/chat/store.ts", ...store);
add("src/pages/chat-page.tsx", ...page);
add("src/net/socket.ts", ...socket);
add("src/net/queue.ts", null, queue);
add("src/auth/session.ts", ...session);
add("src/settings/defaults.ts", ...settings);
add("src/net/throttle.ts", ...throttle);
add(
  "db/migrations/0042_merged_chats.sql",
  null,
  "alter table chats add column merged_from text;\ncreate index chats_merged_from on chats (merged_from);\n",
);
add(
  "package.json",
  '{\n  "name": "shop-chat",\n  "dependencies": {\n    "react": "^19.2.0"\n  }\n}\n',
  '{\n  "name": "shop-chat",\n  "dependencies": {\n    "react": "^19.2.0",\n    "sturdy-socket": "^2.1.0"\n  }\n}\n',
);
add(
  "pnpm-lock.yaml",
  each(40, (i) => `  part-${i}: 1.0.${i}`) + "\n",
  each(900, (i) => `  part-${i}: 1.1.${i}`) + "\n",
);
add(
  "src/api/types.gen.ts",
  `// Code generated by the schema. DO NOT EDIT.\n${filler("type", 80)}\n`,
  `// Code generated by the schema. DO NOT EDIT.\n${filler("kind", 400)}\n`,
);
for (const name of [
  "merge",
  "store",
  "order",
  "socket",
  "queue",
  "backoff",
  "session",
  "defaults",
  "chat-page",
  "banner",
])
  add(
    `test/${name}.test.ts`,
    `test("${name} works", () => {});\n`,
    `test("${name} works", () => {});\n${each(14, (i) => `test("${name} holds in case ${i}", () => check(${i}));`)}\n`,
  );
for (let i = 1; i <= 20; i++)
  add(`test/__snapshots__/screen-${i}.snap`, `exports[1] = "a";\n`, `${each(30, (n) => `exports[${n}] = "b${i}";`)}\n`);
for (let i = 1; i <= 12; i++) {
  const icon = `<svg viewBox="0 0 16 16"><path d="M${i} 0h8v${i}z"/><circle r="${i}"/></svg>\n`;
  add(`src/icons/icon-${i}.svg`, icon, null);
  add(`src/ui/icons/icon-${i}.svg`, null, icon);
}
for (const [name, words] of Object.entries({
  "docs/chats.md": "Chats with the same person are shown as one.",
  "docs/offline.md": "What you write offline is sent once you're back.",
  "src/chat/order.ts": "export const byNewest = (a, b) => a.at - b.at;",
  "src/chat/twin.ts": "export const isTwin = (a, b) => a.people.join() === b.people.join();",
  "src/net/status.ts": 'export const STATUSES = ["open", "waiting", "closed"];',
  "src/settings/merge-switch.tsx": "export const MergeSwitch = () => <Switch name='mergeChats' label='Merge chats' />;",
  "src/ui/merged-note.tsx": "export const MergedNote = ({ chat }) => <p>Merged with {chat.mergedFrom}</p>;",
}))
  add(name, "old\n", `${words}\n`);

const description = `Two chats with the same person become one, and stay one after a reconnect.

What you write while offline waits in order and is sent once you're back.

## Read these first

### Merged chats
- \`src/chat/merge.ts\`: the one rule for which copy of a message wins
- \`src/chat/store.ts\`: old links still find a merged chat
- \`src/pages/chat-page.tsx\`: says so when a chat was merged

### Reconnect
- \`src/net/socket.ts\`: waits longer after each miss, so a server that's back isn't flooded
- \`src/net/queue.ts\`: sends what you wrote offline, in order
- \`src/pages/chat-page.tsx\`: the banner after a reconnect

### Sign-in
- \`src/auth/session.ts\`: a merged chat asks who could read both

### Settings
- \`src/settings/defaults.ts\`: merging is on for everyone

You can skip the snapshots, the moved icons and the generated types.
`;
export const PULL = { before, after, description, title: "Merged chats stay merged" };
