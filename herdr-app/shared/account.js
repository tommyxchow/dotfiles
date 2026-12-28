// Labels survive a change of program in a terminal. Only a live local Claude HQ
// selects the second account. Older sessions have no label and ran on the main one.
export const accountOf = (k) => (k?.labels?.["tc.account"] === "claude2" ? "claude2" : "claude");
export const local = (k) => !k.address.includes("/");
export const hqAccount = (all) =>
  accountOf(
    all.find((k) => local(k) && k.state === "live" && k.program?.key === "claude" && k.labels?.["tc.agent"] === "hq"),
  );
