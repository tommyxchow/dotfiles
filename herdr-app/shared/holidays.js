// What an agent's little figure wears on a holiday (figure.js), for a day or three, and always holding still. They're the days the
// United States keeps for fun, some only in a few states, and none of its solemn ones, like Memorial Day.
//
// To change it: a day is one line in HOLIDAYS. `on` is its dates, as month-day, or whether a date is one, on this computer's own
// clock. `wears` is what goes on the character or `behind` it: a drawing in tc-docs, how many px wide and tall it is, and where
// its corner sits on Claude's standing one, whose head is `HEAD` px down a 24px square. `cheering` moves it aside for raised arms, and `asleep` for
// one lying down. Another harness's says in figure.js where one fits it differently. An animal, and HQ's dragon, has it in the middle of its head (animals.js), but for what
// `isHeld`, and nothing that `isFace`. `is` is a drawing in place of the character, with one for
// each animal, and for each harness and pose. `land` is what the land itself has, in the hills at the sidebar's bottom, and Home has its fireworks too:
//
//   things        what stands there or hangs in the sky, by its name in tc-side/hills-feasts.js
//   fireworks     after dark (fireworks.js), each pair a burst's own color and its tips'
//   lights        the city's at night, from the left to the right
//   moon          another one, as in ORBS in tc-side/hills-bay.js, `isYoungMoon` for only its edge, or `isMoonless` for none
//   hasSleigh     one goes over the hills after dark
//   hasShower     a star falls every minute or two
//
// Days with only that are in LAND_DAYS. They come from more of the world. The solemn ones have nothing there either.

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
// The other days that go by a moon, each as its first day. Mid-Autumn is from the Hong Kong Observatory too, Diwali from India's own list and its main night, and Hanukkah's is the day
// after its first candle. Eid is as reckoned ahead, and where it goes by who sees the moon it can be a day later.
const MID_AUTUMN = [
  "2027-9-15",
  "2028-10-3",
  "2029-9-22",
  "2030-9-12",
  "2031-10-1",
  "2032-9-19",
  "2033-9-8",
  "2034-9-27",
  "2035-9-16",
  "2036-10-4",
  "2037-9-24",
  "2038-9-13",
  "2039-10-2",
  "2040-9-20",
];
const DIWALI = [
  "2027-10-29",
  "2028-10-17",
  "2029-11-5",
  "2030-10-26",
  "2031-11-14",
  "2032-11-2",
  "2033-10-22",
  "2034-11-10",
  "2035-10-30",
  "2036-10-18",
];
const HANUKKAH = [
  "2027-12-25",
  "2028-12-13",
  "2029-12-2",
  "2030-12-21",
  "2031-12-10",
  "2032-11-28",
  "2033-12-17",
  "2034-12-7",
  "2035-12-26",
  "2036-12-14",
  "2037-12-3",
  "2038-12-22",
  "2039-12-12",
  "2040-11-30",
];
const EID = [
  "2027-3-9",
  "2028-2-26",
  "2029-2-14",
  "2030-2-4",
  "2031-1-24",
  "2032-1-14",
  "2033-1-3",
  "2033-12-23",
  "2034-12-12",
  "2035-12-1",
  "2036-11-19",
  "2037-11-9",
  "2038-10-29",
  "2039-10-19",
  "2040-10-7",
];
const named = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`,
  daysOn = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n),
  isIn = (days) => (d) => days.includes(named(d)),
  isLunar = isIn(LUNAR);
// Which of its eight nights it is, or 0.
const candles = (d) => 1 + [0, 1, 2, 3, 4, 5, 6, 7].findIndex((n) => HANUKKAH.includes(named(daysOn(d, 1 - n))));
// The first Sunday after spring's first full moon, as the church counts it (the Gregorian computus, by Butcher).
export function easterOf(year) {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30,
    l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}
// The last Sunday of June, and the two days before it.
const isPride = (d) =>
  [0, 1, 2].some((n) => daysOn(d, n).getDay() === 0 && daysOn(d, n).getMonth() === 5 && daysOn(d, n).getDate() > 23);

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
    on: (d) => isLunar(d) || isLunar(daysOn(d, 1)),
    wears: [{ art: "lantern", w: 18, h: 24, left: 0, top: -12, cheering: { left: -2.5 }, isHeld: true }],
    land: {
      fireworks: [
        ["#ff9a7a", "#ff4a36"],
        ["#ffe9a0", "#ffb02e"],
      ],
      things: ["red lanterns"],
    },
  },
  {
    name: "St. Patrick's Day",
    on: on("3-17"),
    wears: [{ art: "green-hat", w: 18, h: 12, left: 3, top: -6 }],
    land: { things: ["rainbow", "pot of gold"], lights: ["#7df0a0"] },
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
      things: ["stars and stripes"],
    },
  },
  {
    name: "Halloween",
    on: on("10-31"),
    is: "ghost",
    land: { things: ["lit pumpkins", "bats"], moon: [35, 69, 9, "#ffcf9a", true] },
  },
  // The fourth Thursday of November. A turkey's tail behind it, and its beak.
  {
    name: "Thanksgiving",
    on: (d) => d.getMonth() === 10 && d.getDay() === 4 && Math.ceil(d.getDate() / 7) === 4,
    wears: [
      { art: "feathers", w: 30, h: 15, left: -3, top: -8, behind: true },
      { art: "beak", w: 6, h: 5, left: 9, top: 10, isFace: true },
    ],
    land: { things: ["smoke", "harvest"] },
  },
  {
    name: "Christmas",
    on: on("12-24", "12-25", "12-26"),
    wears: [{ art: "santa-hat", w: 16, h: 13, left: 10, top: -5, cheering: { left: 5 } }],
    land: (d) => ({ things: ["house lights"], hasSleigh: d.getDate() === 24 }),
  },
];
// Days that only the land keeps, and nobody wears anything for.
export const LAND_DAYS = [
  { name: "Valentine's Day", on: on("2-14"), land: { things: ["hearts"] } },
  { name: "Lantern Festival", on: (d) => isLunar(daysOn(d, -14)), land: { things: ["sky lanterns"] } },
  { name: "Eid al-Fitr", on: isIn(EID), land: { things: ["gold lanterns"], isYoungMoon: true } },
  { name: "April Fools' Day", on: on("4-1"), land: { things: ["duck"] } },
  { name: "Easter", on: (d) => named(d) === named(easterOf(d.getFullYear())), land: { things: ["eggs"] } },
  { name: "Cinco de Mayo", on: on("5-5"), land: { things: ["paper flags"] } },
  {
    name: "Pride",
    on: isPride,
    land: {
      things: ["pink triangle", "rainbow flag"],
      lights: ["#ff7a70", "#ffb060", "#ffe070", "#7fe08a", "#80a8ff", "#c088f0"],
    },
  },
  {
    name: "Mid-Autumn Festival",
    on: isIn(MID_AUTUMN),
    land: { things: ["red lanterns", "rabbit"], moon: [35, 66, 10, "#ffe2a6", true] },
  },
  // Two real showers of falling stars, on the nights with the most.
  { name: "Perseids", on: on("8-12"), land: { hasShower: true } },
  { name: "Geminids", on: on("12-13"), land: { hasShower: true } },
  { name: "Diwali", on: isIn(DIWALI), land: { things: ["lamps", "marigold string"], isMoonless: true } },
  { name: "Day of the Dead", on: on("11-1", "11-2"), land: { things: ["marigolds", "candles", "sugar skull"] } },
  { name: "Hanukkah", on: (d) => candles(d) > 0, land: (d) => ({ things: ["menorah"], nth: candles(d) }) },
];

// What the land has on a day. That goes from six in the morning to the next, so a night that began on a holiday has it until it's over.
const NIGHT_MS = 6 * 3600_000;
// Two of them on one day have both.
/**
 * @typedef {{ things?: string[], fireworks?: string[][], lights?: string[], moon?: any[], isYoungMoon?: boolean, isMoonless?: boolean, hasSleigh?: boolean, hasShower?: boolean, nth?: number }} Land
 * @returns {Land}
 */
export function landOn(now = Date.now()) {
  const d = new Date(now - NIGHT_MS),
    all = [...HOLIDAYS, ...LAND_DAYS]
      .filter((one) => one.land && one.on(d))
      .map(({ land }) => (typeof land === "function" ? land(d) : land));
  return all.length > 1
    ? Object.assign({}, ...all, { things: all.flatMap(({ things = [] }) => things) })
    : (all[0] ?? NOTHING);
}
const NOTHING = {};

export const holiday = (now = new Date()) => HOLIDAYS.find((one) => one.on(now)) ?? null;
