// What each panel of the made-up window gets as "herdr" (../mock.mjs writes that in): Herdr's own, without what would leave the window.
import * as real from "herdr";
import { commandRule, seal } from "./mock-seal.js";
export * from "herdr";

const mock = seal();
export function run(name, args) {
  const now = commandRule(name, args, mock.rules);
  if (now) return real.run(...now);
  mock.refuse(name, "it would leave the made-up window");
  mock.flash?.(name);
  return null;
}
const no = (name, answer) => () => (mock.refuse(name, "it would leave the made-up window"), answer);
export const sendFeedback = async () => {
    throw new Error(mock.refuse("sendFeedback", "nothing is sent from the made-up window"));
  },
  feedbackPasteImage = no("feedbackPasteImage", null), // It reads the clipboard.
  feedbackPickImages = async () => no("feedbackPickImages", [])(),
  feedbackAttachImages = no("feedbackAttachImages", []);
