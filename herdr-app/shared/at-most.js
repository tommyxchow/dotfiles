// Keeps a long list of files from being asked for all at once. All our panels together may wait for 1024 things, and Herdr refuses the
// next one, in whichever panel that is. A reload makes that far nearer than it looks: Herdr counts what the old copy waits for until the
// new one has started, and an install that lands in pieces reloads a panel that is still reading (12/24: Docs asked for 300 texts as it
// started and 300 more once it had its list, and with a slow disk the next copy couldn't start).
//
// One for each piece of work, never one for a whole file: when its panel closes or is reloaded, what it waits for never comes, and a
// count kept for longer would stay full.

export const AT_MOST = 100;

// Gives a function that runs what it's handed, `most` at a time and in order, and gives what came of each.
export function atMost(most = AT_MOST) {
  const waiting = [];
  let under = 0;
  const next = () => {
    while (under < most && waiting.length) {
      const { ask, is, no } = waiting.shift();
      under++;
      const over = (tell) => (got) => {
        under--;
        next(); // First, or what's told could ask for more and go ahead of those that wait.
        tell(got);
      };
      try {
        ask().then(over(is), over(no));
      } catch (e) {
        under--; // Not through `over`, which would go one call deeper for each of a long list that's refused.
        no(e);
      }
    }
  };
  return (ask) =>
    new Promise((is, no) => {
      waiting.push({ ask, is, no });
      next();
    });
}
