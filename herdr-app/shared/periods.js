// How many days the two views of Analytics have, and the recap of a longer while. The buttons, every sentence, the charts and what's counted go by these
// numbers. Thirty and not four weeks, since that's what a month is to people. Calls nothing of Herdr's, since bin/analytics.mjs counts by it too.

export const WEEK = 7;
export const PERIODS = { week: WEEK, month: 30 };
export const daysSay = (days) => `${days} days`;
