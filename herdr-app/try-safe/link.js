// A link pressed in a terminal, which Herdr opens itself unless a mod takes it. Last in the layout's
// list, so a mod that handles its own links still gets them.
import { guard } from "./guard.js";

export function handleLink({ link }) {
  guard().open(link.url ?? link.raw);
  return "handled";
}
