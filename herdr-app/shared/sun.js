// When the sun is up, by the clock and the date alone, since nothing here knows where you are: as it is in the middle of a time zone, as
// far north as San Francisco, Washington, Lisbon, Athens and Seoul. From Los Angeles to New York that's within half an hour of the real one.

const LATITUDE = (38 * Math.PI) / 180,
  HOUR = 3_600_000;

// In hours of that day, on this computer's clock: { rise, noon, set }.
export function sunTimes(at) {
  const d = new Date(at),
    year = d.getFullYear(),
    day = Math.round((+new Date(year, d.getMonth(), d.getDate(), 12) - +new Date(year, 0, 1, 12)) / (24 * HOUR)),
    tilt = -0.409 * Math.cos(((2 * Math.PI) / 365) * (day + 10)),
    half = (12 / Math.PI) * Math.acos(-Math.tan(LATITUDE) * Math.tan(tilt)),
    usual = Math.max(new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset()),
    noon = 12 + (usual - d.getTimezoneOffset()) / 60;
  return { rise: noon - half, noon, set: noon + half };
}
// When the sidebar's hills go from night into dawn and from dusk into night, in hours of that day.
export function nightTurns(at) {
  const { rise, set } = sunTimes(at);
  return { ends: rise - 0.6, starts: set + 0.7 };
}
export function isNight(at) {
  const { ends, starts } = nightTurns(at),
    hour = hourOf(at);
  return hour < ends || hour >= starts;
}
export const hourOf = (at) => {
  const d = new Date(at);
  return d.getHours() + d.getMinutes() / 60;
};
