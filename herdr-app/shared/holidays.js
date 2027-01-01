// What an agent's little figure wears on a holiday (figure.js), for a day or three, and always holding still. They're the days the
// United States keeps for fun, some only in a few states, and none of its solemn ones, like Memorial Day.
//
// To change it: a day is one line in HOLIDAYS. `on` is its dates, as month-day, or whether a date is one, on this computer's own
// clock. `wears` is what goes on the character or `behind` it: a drawing in tc-docs, how many px wide and tall it is, and where
// its corner sits on Claude's standing one, whose head is `HEAD` px down a 24px square. `cheering` moves it aside for raised arms, and `asleep` for
// one lying down. Another harness's says in figure.js where one fits it differently. An animal, and HQ's dragon, has it in the middle of its head (animals.js), but for what
// `isHeld`, and nothing that `isFace`. `is` is a drawing in place of the character, with one for
// each animal, and for each harness and pose. `land` is what the land itself has, in the hills at the sidebar's bottom and some of it on Home too:
//
//   fireworks   after dark (fireworks.js), each pair a burst's own color and its tips'

export const HEAD = 5;
const on =
  (...days) =>
  (d) =>
    days.includes(`${d.getMonth() + 1}-${d.getDate()}`);
// The first day of the year in China, from the Hong Kong Observatory's tables (hko.gov.hk/en/gts/time/conversion.htm). A calendar built
// into a system is no help: Herdr's engine has none, and the usual one is a day off in 2027 and 2030, whose new moons are minutes from midnight.
export const LUNAR = [
  "2027-2-6",
  "2028-1-26",
  "2029-2-13",
  "2030-2-3",
  "2031-1-23",
  "2032-2-11",
  "2033-1-31",
  "2034-2-19",
  "2035-2-8",
  "2036-1-28",
  "2037-2-15",
  "2038-2-4",
  "2039-1-24",
  "2040-2-12",
];
const isLunar = (d) => LUNAR.includes(`${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`),
  dayAfter = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

export const HOLIDAYS = [
  {
    name: "New Year's",
    on: on("12-31", "1-1"),
    land: {
      fireworks: [
        ["#ffe9a8", "#ffb84d"], // Gold, silver, pink and green.
        ["#f2f6ff", "#9fc4ff"],
        ["#ff9ad0", "#c77dff"],
        ["#a8ffe0", "#4fd8c0"],
      ],
    },
    wears: [{ art: "party-hat", w: 30, h: 18, left: -3, top: -12 }],
  },
  {
    name: "Lunar New Year",
    on: (d) => isLunar(d) || isLunar(dayAfter(d)),
    wears: [{ art: "lantern", w: 18, h: 24, left: 0, top: -12, cheering: { left: -2.5 }, isHeld: true }],
    land: {
      fireworks: [
        ["#ff9a7a", "#ff4a36"],
        ["#ffe9a0", "#ffb02e"],
      ],
    },
  },
  {
    name: "St. Patrick's Day",
    on: on("3-17"),
    wears: [{ art: "green-hat", w: 18, h: 12, left: 3, top: -6 }],
  },
  {
    name: "The Fourth of July",
    on: on("7-4"),
    wears: [{ art: "star-hat", w: 18, h: 13, left: 3, top: -7 }],
    land: {
      fireworks: [
        ["#ff8a80", "#ff4d4d"],
        ["#ffffff", "#cdd6ff"],
        ["#9dbcff", "#5584ff"],
      ],
    },
  },
  { name: "Halloween", on: on("10-31"), is: "ghost" },
  // The fourth Thursday of November. A turkey's tail behind it, and its beak.
  {
    name: "Thanksgiving",
    on: (d) => d.getMonth() === 10 && d.getDay() === 4 && Math.ceil(d.getDate() / 7) === 4,
    wears: [
      { art: "feathers", w: 30, h: 15, left: -3, top: -8, behind: true },
      { art: "beak", w: 6, h: 5, left: 9, top: 10, isFace: true },
    ],
  },
  {
    name: "Christmas",
    on: on("12-24", "12-25", "12-26"),
    wears: [{ art: "santa-hat", w: 16, h: 13, left: 10, top: -5, cheering: { left: 5 } }],
  },
];

// What the land has on a day. That goes from six in the morning to the next, so a night that began on a holiday has it until it's over.
const NIGHT_MS = 6 * 3600_000;
/** @type {(now?: number) => { fireworks?: string[][] }} */
export const landOn = (now = Date.now()) =>
  HOLIDAYS.find(({ on, land }) => land && on(new Date(now - NIGHT_MS)))?.land ?? {};

export const holiday = (now = new Date()) => HOLIDAYS.find((one) => one.on(now)) ?? null;
