// `work`, or an error once it has taken `ms`. Herdr ends whatever runs too long on a busy computer, for good and without a word, so a loop that
// waits for that would wait for ever: on 2026-12-25 one such read left the Inbox deaf to HQ's board until Herdr was started again.
export const unlessCut = (cx, work, ms) =>
  Promise.race([
    work,
    new Promise((_, no) => cx.timer?.after(ms, () => no(Object.assign(new Error("it was cut off"), { isCut: true })))),
  ]);
