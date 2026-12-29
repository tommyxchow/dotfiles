// A Claude Code mod: a reply's files open here and its pull requests offer GitHub and Changes (tc-docs' `link=` command).
//
// Claude Code takes clicks itself in full screen. It reads `C:/a.md` as an address of a kind called `c:` and drops the click without a
// word (2.1.358), so each such link is drawn as `file:///C:/a.md`. The reply itself isn't changed. Two kinds of click get there:
//
// - A plain one comes here, and goes to Herdr.
// - Ctrl+click, or Cmd+click, is Herdr's own (tc-docs/link.js), as long as it knows the link. It forgets the ones on screen when its
//   window restarts (herdrdev/herdr-core#288), and Claude Code would then show the file in its folder. So each is drawn again as the
//   terminal gets the focus back, under another spelling of its address, since only what changed is sent.

import { withAddresses } from "./links.js";

function nameOf(link) {
  const name = link
    .replace(/#[^/]*$/, "")
    .split("/")
    .slice(-2)
    .join("/");
  try {
    return decodeURIComponent(name);
  } catch {
    return name; // A lone `%`, which an address can hold.
  }
}

async function openInHerdr($, link) {
  const { exitCode } = await $.process.run(["herdr-app", "do", `tc-docs.link=${link}`]).catch(() => ({ exitCode: 1 }));
  if (exitCode !== 0) $.ui.toast(`Couldn't open ${nameOf(link)}: Herdr's window didn't answer`);
}

// Claude Code's own drawing answers no press, so in full screen the reply is drawn here, the way it draws one.
const MOST = 256; // As many links as one drawing can answer.
export function register(on) {
  on("ui.render", { component: "AssistantMessage" }, async ($, e, next) => {
    if (e.surface !== "terminal") return next(e);
    const home = (await $.env.get("HOME")) ?? (await $.env.get("USERPROFILE")) ?? "~",
      { value: focus } = await $.state.get({ plugin: "engine", key: "focus" }),
      inHerdr = await $.env.get("HC_TERMINAL_ID"),
      { drawn, links } = withAddresses(e.props.text, home, focus === "focused", Boolean(inHerdr));
    if (!links.length) return next(e);
    if (!inHerdr || !e.viewport?.isFullscreen || e.props.isSummary || links.length > MOST)
      return next({ ...e, props: { ...e.props, text: drawn } });
    const { Box, Markdown, Text } = $.ui.resolve(e);
    return Box({
      flexDirection: "row",
      marginTop: 1,
      children: [
        Text({ color: "text", children: [e.props.isFirstOfReply ? "● " : "  "] }),
        Box({
          flexDirection: "column",
          flexShrink: 1,
          flexGrow: 1,
          children: [
            Markdown({
              key: "reply",
              text: drawn,
              pressableLinks: links,
              onLinkPress: ({ href }) => openInHerdr($, href),
            }),
          ],
        }),
      ],
    });
  });
}
