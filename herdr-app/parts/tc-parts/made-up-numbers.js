// A made-up week and month for the Analytics page, in the shape bin/analytics.mjs leaves them (its `spanOf`), for the kitchen sink, the page's
// test and the private windows (stand-ins.mjs). The same numbers each time, on the days up to `now`. No Herdr imports, so Node can read it.

const DAY = 24,
  HOUR = 60;
const sum = (list) => list.reduce((all, n) => all + n, 0);
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? null;
const midnight = (now, back) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
};
function chances(seed) {
  let n = seed;
  const next = () => (n = (n * 16807) % 2147483647) / 2147483647;
  return { next, bell: () => (next() + next() + next() + next() - 2) / 1.2 };
}

const USED = {
  workers: [212, 268, 158, 176, 231, 305, 174],
  helpers: [96, 131, 62, 71, 108, 166, 83],
  hq: [71, 88, 40, 44, 69, 92, 51],
  own: [18, 22, 31, 27, 14, 20, 11],
};
// How much of each day went to each project, the last to none that has a name.
const PROJECTS = [
  ["shop", 0.46],
  ["billing", 0.27],
  ["notes", 0.13],
  ["site", 0.09],
  ["", 0.05],
];
const SHIPPED = [84, 107, 61, 58, 96, 118, 88],
  TOOK = [74, 68, 66, 57, 49, 52, 44];
// Minutes sessions stood waiting, from 8am in twos.
const STOOD = [
  [40, 22, 10, 8, 12, 30, 26],
  [12, 8, 96, 88, 74, 10, 14],
  [18, 10, 142, 120, 131, 22, 9],
  [9, 14, 118, 134, 92, 16, 21],
  [22, 6, 84, 71, 66, 9, 6],
  [48, 57, 61, 52, 70, 44, 0],
  [10, 12, 14, 8, 16, 21, 0],
  [6, 9, 5, 11, 7, 12, 0],
  [90, 64, 24, 31, 58, 102, 0],
];
// One's chats, one a day back from today and each with a little less than the one after it, `dollars` in all. The first of them can be from before.
const chatsOf = (now, many, dollars, hour = 9) => {
  const shares = Array.from({ length: many }, (_, i) => 1 + ((i * 5) % 7) / 4),
    all = sum(shares);
  return shares.map((share, i) => ({
    at: midnight(now, i) + (hour * HOUR - 17 + ((i * 41) % 90)) * 60_000,
    dollars: (dollars * share) / all,
  }));
};
const usual = (low, mid, high) => ({ low, mid, high });

// What kind of work used how much of those parts, `reviewed` of the helpers' for reviews, and `last` the shares of the week before.
const workOf = (now, parts, { reviewed = 0.6, last = {}, plan = null } = {}) => {
  const used = Object.fromEntries(parts.map(({ id, values }) => [id, sum(values)])),
    all = sum(Object.values(used)),
    kinds = { ...used, reviews: used.helpers * reviewed, helpers: used.helpers * (1 - reviewed) };
  return {
    rows: Object.entries(kinds)
      .map(([id, n]) => ({ id, share: n / all, was: last[id] ?? null }))
      .sort((a, b) => b.share - a.share),
    days: parts[0].values.length,
    plan: plan && { used: plan, from: (Math.floor(now / 3_600_000) - 98) * 3_600_000 }, // As the ring has it in the private windows (stand-ins.mjs).
  };
};

// The private reply on the same made-up dates as the two saved periods.
export function modelReply(now, make = numbers) {
  const astra = "gpt-6.3-astra",
    made = Array.from({ length: 30 }, (_, i) => ({
      at: midnight(now, i),
      calls: 80 + i,
      jobs: 1 + (i % 4),
      back: i % 5 === 0 ? 1 : 0,
    }));
  const rows = (days) => {
    const { usage } = make(now, days),
      inSpan = made.filter((day) => day.at >= midnight(now, days - 1));
    if (!usage?.projects?.length) return { list: [], jobs: [] };
    const models = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2", null];
    const list = usage.projects.map(({ name, values }, i) => {
      const dollars = sum(values),
        model = models[i];
      return {
        project: name,
        model,
        effort: ["medium", "high", null, "high", null][i],
        units: Math.round(dollars * 1e10),
        tokens: model ? Math.round(dollars * 85000) : null,
        calls: model ? Math.round(dollars * 3) : null,
        unpriced: false,
      };
    });
    const calls = sum(inSpan.map((day) => day.calls));
    list.push({
      project: "shop",
      model: astra,
      effort: "high",
      units: null,
      tokens: calls * 42810,
      calls,
      unpriced: true,
    });
    if (usage.unpriced)
      list.push({
        project: usage.projects[0].name,
        model: "a-model-with-a-long-preview-version-20261221",
        units: null,
        tokens: 7218,
        calls: 8,
        unpriced: true,
      });
    const jobs = list
      .filter((r) => r.model)
      .slice(0, 5)
      .map(({ project, model, effort }, i) => {
        const count = sum(inSpan.map((day) => day.jobs)) * [3, 2, 1, 1, 4][i],
          known = i === 3 ? 4 : count - i;
        return {
          project,
          model,
          effort,
          jobs: count,
          known,
          sentBack: i === 3 ? 1 : sum(inSpan.map((day) => day.back)) * (1 + i),
        };
      });
    return { list, jobs };
  };
  const week = rows(7),
    month = rows(30);
  return {
    left: 0,
    all: 0,
    at: now,
    models: { week: week.list, month: month.list },
    jobs: { week: week.jobs, month: month.jobs },
  };
}

// What shipped, by name, and the share of its time each part had.
const TITLES = [
    "Say when a parcel left on the order page",
    "Refunds show in the monthly total",
    "Search finds an order by its street",
    "The help pages open beside the cart",
    "Every country rounds its own tax",
    "The invoice list keeps its place",
    "A label prints on one page again",
  ],
  SHARES = [
    { start: 0.86, build: 0.09, review: 0.03, land: 0.02 },
    { start: 0.05, build: 0.09, review: 0.03, held: 0.81, land: 0.02 },
    { start: 0.2, build: 0.55, review: 0.18, held: 0.04, land: 0.03 },
    { start: 0.79, build: 0.13, review: 0.05, land: 0.03 },
    { start: 0.12, build: 0.27, review: 0.54, held: 0.04, land: 0.03 },
    { start: 0.3, build: 0.38, review: 0.16, held: 0.1, land: 0.06 },
    { "start-build": 0.8, land: 0.2 },
  ];
const partsOf = (minutes, k) => {
  const parts = Object.entries(SHARES[k % SHARES.length]).map(([id, share]) => [id, Math.round(minutes * share)]);
  parts[0][1] += minutes - sum(parts.map(([, n]) => n));
  return parts.filter(([, n]) => n > 0);
};
// Which of them all it is, the slowest first, so the five that are listed are each about another part.
const ranked = (days) =>
  days
    .flatMap((list, day) => list.map((minutes, nth) => ({ minutes, day, nth })))
    .sort((a, b) => b.minutes - a.minutes)
    .map((one, k) => ({ ...one, title: TITLES[k % TITLES.length], parts: partsOf(one.minutes, k) }));
const slowestOf = (days) =>
  ranked(days)
    .slice(0, 5)
    .map(({ parts, ...one }) => ({ ...one, slow: [...parts].sort((a, b) => b[1] - a[1])[0] }));
// The file beside it, with each thing that shipped (`thingsOf` in bin/analytics.mjs).
const liveAt = (day, nth) => day + (10 * HOUR + ((nth * 37) % 360)) * 60_000 + nth;
export function things({ v, days, ships }) {
  const all = days.map(() => []);
  for (const { day, nth, title, minutes, parts } of ships ? ranked(ships.days) : []) {
    const at = ships.at[day][nth];
    all[day][nth] = { title, from: at - minutes * 60_000, at, to: at, minutes, parts };
  }
  return { v, days: all };
}

export function numbers(now, many = 7) {
  const { next, bell } = chances(7),
    days = Array.from({ length: many }, (_, i) => midnight(now, many - 1 - i)),
    // The weeks before the last had a little less each.
    week = (i) => Math.floor((many - 1 - i) / 7),
    spread = (list, drop = 0.12) =>
      days.map((_, i) =>
        Math.round(list[(i + 7 * many - many) % 7] * (1 - drop * week(i)) * (week(i) ? 0.8 + next() * 0.4 : 1)),
      ),
    parts = Object.entries(USED).map(([id, list]) => ({ id, values: spread(list) })),
    byDay = days.map((_, i) => sum(parts.map(({ values }) => values[i]))),
    shipped = spread(SHIPPED),
    took = shipped.map((n, i) => {
      const mid = TOOK[i % 7] * (1 + 0.18 * week(i));
      return Array.from({ length: n }, () =>
        Math.round(Math.min(1400, Math.max(4, mid * Math.exp(bell() * 0.95 + (next() < 0.07 ? 1.7 : 0))))),
      );
    }),
    all = sum(shipped),
    weeks = many / 7,
    dollars = sum(byDay);
  return {
    v: 1,
    at: now,
    days,
    reading: null,
    normal: [
      {
        id: "usage",
        value: dollars / weeks,
        usual: usual(2180, 2560, 2890),
        stands: dollars / weeks > 2890 ? "more" : "usual",
      },
      { id: "shipped", value: all / weeks, usual: usual(390, 455, 540), stands: all / weeks > 540 ? "more" : "usual" },
      {
        id: "live",
        value: middle(took.flat()),
        usual: usual(66, 78, 95),
        stands: middle(took.flat()) < 66 ? "less" : "usual",
      },
      { id: "answer", value: 11, usual: usual(8, 12, 19), stands: "usual" },
      { id: "wrong", value: 9, usual: usual(7, 11, 14), stands: "usual" },
      { id: "full", value: 42, usual: null, stands: null, waits: midnight(now, -25) },
      { id: "limits", value: 2, usual: null, stands: null, waits: midnight(now, -25) },
    ],
    usage: {
      parts,
      projects: PROJECTS.map(([name, share], k) => ({
        name,
        values: byDay.map((n, i) => n * Math.max(0.01, share + (k === 1 ? 0.08 : k ? 0 : -0.08) * Math.sin(i * 2))),
        ...(name && { shipped: Math.round(all * [0.31, 0.38, 0.14, 0.08][k]) }),
      })),
      sessions: [
        ["hq", 455, Math.round(5 * weeks)],
        ["invoice-export", 268, 3],
        ["search-speed", 221],
        ["tax-rules", 164],
        ["parcel-dates", 118],
      ].map(([name, n, chats]) => {
        const dollars = n * Math.sqrt(weeks);
        return { name, dollars, ...(chats && { chats: chatsOf(now, chats, dollars) }) };
      }),
      others: { many: Math.round(38 * weeks), dollars: dollars - 1226 * Math.sqrt(weeks) },
      unpriced: false,
    },
    work: workOf(now, parts, {
      last: { workers: 0.57, reviews: 0.12, helpers: 0.1, hq: 0.16, own: 0.05 },
      plan: many === 7 ? 41 : null,
    }),
    ships: {
      days: took,
      at: took.map((list, i) => list.map((_, nth) => liveAt(days[i], nth))),
      shipped,
      mid: middle(took.flat()),
      before: 81,
      slowest: slowestOf(took),
    },
    steps: {
      all: 56,
      parts: [
        { id: "start", value: 17, usual: 30 },
        { id: "build", value: 21, usual: 24 },
        { id: "review", value: 9, usual: 11 },
        { id: "held", value: 6, usual: 8 },
        { id: "land", value: 3, usual: 3 },
      ],
    },
    waits: {
      since: midnight(now, 40),
      rows: STOOD.map((row) => spread(row, 0.05)),
      longest: [
        { name: "Which date goes on a resent invoice?", by: "invoice-export", minutes: 3 * HOUR + 12 },
        { name: "Push the new tax rounding to main?", by: "tax-rules", minutes: 2 * HOUR + 41, isOpen: true },
        { name: "Can the old export page go?", by: "invoice-export", minutes: 2 * HOUR + 5 },
        { name: "receipts", isSession: true, minutes: 96 },
        { name: "receipts", isSession: true, minutes: 71 },
      ].map((one, i) => ({
        ...one,
        from: midnight(now, i + 1) + 14 * HOUR * 60_000,
      })),
    },
  };
}

// ---- the same page with less, or more, to go by

// Counted yesterday, on the first day there was any usage.
export function oneDay(now) {
  const all = numbers(now),
    rows = all.work.rows.slice(0, 2).map((one, i) => ({ ...one, share: [0.994, 0.006][i], was: null }));
  return { ...all, at: now - 20 * 3_600_000, work: { rows, days: 1, plan: null } };
}

const none = (n) => Array.from({ length: n }, () => 0);
// The first days: nothing usual yet, what's used still being read, and too few things for their steps.
export function first(now) {
  const all = numbers(now);
  return {
    ...all,
    reading: { left: 62, all: 100, isDue: true },
    normal: all.normal.map(({ id, value }) =>
      id === "usage"
        ? { id, value: null, usual: null, waits: "reading" }
        : { id, value, usual: null, stands: null, waits: midnight(now, -25) },
    ),
    usage: { waits: "reading" },
    work: { waits: "reading" },
    ships: {
      days: [[], [], [], [], [], [40], [75, 31]],
      at: [[], [], [], [], [], [liveAt(midnight(now, 1), 0)], [0, 1].map((nth) => liveAt(midnight(now, 0), nth))],
      shipped: [0, 0, 0, 0, 0, 1, 2],
      mid: 40,
      before: null,
      slowest: [],
    },
    steps: null,
    waits: { since: midnight(now, 1), rows: STOOD.map(() => none(7)), longest: [] },
  };
}
// No HQ, and nothing done in the week.
export function empty(now) {
  const { v, at, days } = numbers(now);
  return {
    v,
    at,
    days,
    reading: null,
    normal: [{ id: "usage", value: 0, usual: usual(20, 40, 90), stands: "less" }],
    usage: { parts: [], projects: [], sessions: [], others: { many: 0, dollars: 0 }, unpriced: false },
    ships: null,
    waits: null,
  };
}
// Ten times what's usual, with the longest names, and slow.
export function heavy(now) {
  const LONG =
      "Say when a parcel left on the order page, and which carrier has it, for every country the shop sends to",
    all = numbers(now),
    ten = (list) => list.map((n) => n * 40);
  return {
    ...all,
    normal: all.normal.map((one) =>
      one.usual ? { ...one, value: one.usual.high * 6, stands: "more" } : { ...one, value: DAY * HOUR },
    ),
    usage: {
      ...all.usage,
      parts: all.usage.parts.map((one) => ({ ...one, values: ten(one.values) })),
      projects: all.usage.projects.map((one, i) => ({
        ...one,
        name: one.name && (i ? one.name : "a-project-with-a-very-long-name"),
        values: ten(one.values),
      })),
      // The longest name, one that never ends its first word, and one name in two projects with several chats in each.
      sessions: all.usage.sessions.map((one, i) => ({
        ...one,
        name: [LONG, "invoice-export-for-every-country", "tax-rules", "tax-rules"][i] ?? one.name,
        dollars: one.dollars * 40,
        ...(i < 4 && { chats: chatsOf(now, i ? 3 : 64, one.dollars * 40) }),
        ...([2, 3].includes(i) && { where: ["shop", "a-project-with-a-very-long-name"][i - 2] }),
      })),
      others: { many: 1204, dollars: all.usage.others.dollars * 40 },
      unpriced: true,
    },
    // Reviews passed the work itself, and one kind is next to nothing.
    work: {
      ...all.work,
      rows: [
        { id: "reviews", share: 0.512, was: 0.004 },
        { id: "workers", share: 0.31, was: 0.58 },
        { id: "helpers", share: 0.126, was: 0 },
        { id: "hq", share: 0.049, was: 0.049 },
        { id: "own", share: 0.003, was: 0.4 },
      ],
    },
    ships: {
      ...all.ships,
      days: all.ships.days.map((list) =>
        Array.from({ length: 6 }, () => list.map((n) => Math.min(1400, n * 4))).flat(),
      ),
      shipped: all.ships.shipped.map((n) => n * 6),
      mid: 260,
      slowest: all.ships.slowest.map((one) => ({ ...one, title: LONG, minutes: one.minutes * 9 })),
    },
    waits: {
      ...all.waits,
      longest: all.waits.longest.map((one) => ({ ...one, name: LONG, minutes: one.minutes * 9 })),
    },
  };
}
