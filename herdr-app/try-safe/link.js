// A link pressed in a terminal, which Herdr opens itself unless a mod takes it. Last in the layout's
// list, so a mod that handles its own links still gets them.
import { recordLink } from "./guard.js";

export async function handleLink({ link }) {
  // Herdr drops this runtime when we answer. A failed save still consumes the click.
  await recordLink(link.url ?? link.raw);
  return "handled";
}
