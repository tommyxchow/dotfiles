# My stack

What I use on every computer, what each thing is for, and how it gets there.

**To see what's missing on a computer,** open this repo in Claude Code and say **resync**. It installs what it can, then reads this page against that computer. For the command-line tools alone, `./install.sh` names each missing one with the line that installs it.

Under "Set up by", **installer** means `./install.sh` does it, **resync** means a session does it when I say resync, and **me** means it's in [By hand on a new computer](#by-hand-on-a-new-computer). Everything runs on Mac and Windows unless its row says otherwise. **Personal only** means never on a work computer: [the list](../outside-tools.txt) says what each outside tool sends, and [the sync](upstream.md#what-may-come-to-work) stops at one I haven't cleared.

## Talking to agents

| Tool | What it's for | Set up by |
| --- | --- | --- |
| **Claude Code** | Where the work happens, on Claude models. Its [settings, rules and hooks](../README.md#claude-code) are in this repo. | me, then installer |
| **Herdr** | The window that holds every terminal and agent, with [my own panels](herdr-ui.md) for the sidebar, docs and changes. | me, then installer |
| **HQ** | One session that hands tasks to others, watches everything that runs, and reports back. I type `/hq` in Herdr. [What it sees and can't see](../plugins/tc/skills/hq/references/status.md#what-you-see), and [leaving it working overnight](overnight.md). | installer |
| **My skills** | `review`, `pass`, `pr` and the rest, [listed in the README](../README.md#skills). | installer |
| **OpenCode** | The backup, and the way to every model that isn't Claude. It shares the same rules and skills. | resync, then me |
| **Claude on my phone** | Follows and answers sessions running on the computer. The settings here turn that on. | installer, then me |

## Dictation

| Tool | What it's for | Set up by |
| --- | --- | --- |
| **Claude Code's own** | Hold **Space** in its prompt. It has no word list. It needs a claude.ai sign-in, so with an API key or a cloud provider it doesn't work. | installer |
| **The computer's own** | Everywhere else, on a computer without Hex: **Windows+H**, or on a Mac the **microphone key**, once Dictation is on in its Keyboard settings. | nothing to set up |
| **[Hex](https://github.com/anomalyco/hex)** | Only where I chose to have it, and there it does both jobs above: hold **Right Alt**, or **Right Option** on a Mac. It runs on the computer itself and has [my settings and words](../hex/setup.json). On speakers it turns other audio down while I talk. Hex Annotate records the screen while I talk and draw, for an agent to read. | me, then resync |

## Writing code

| Tool | What it's for | Set up by |
| --- | --- | --- |
| **VS Code** | The Flutter debugger, and typing for longer than a small edit, which Files in Herdr does. Its settings, keys and [fonts](../README.md#what-gets-linked) come from here; its extensions don't. | me, then installer |
| **Command-line tools** | `jq`, `node`, `gh`, `bun`, `curl`, `typescript-language-server`, `chrome-devtools`, `uv`, `ffmpeg`, and `zsh` on a Mac, plus `yt-dlp` and `deno`, which are personal only. [What breaks without each](../machine-tools.sh). | me |
| **Flutter** | Phone apps, with Android Studio, and Xcode on a Mac. | me |
| **Ghostty** | A plain terminal, Mac only. | me, then installer |

## Looking at screens and design

| Tool | What it's for | Set up by |
| --- | --- | --- |
| **Claude in Chrome** | Everyday browsing on sites I'm signed in to. | me |
| **`chrome-devtools`** | A page that's slow, broken or being built, in a clean browser or mine. [How sessions use it](../.claude/references/browser.md). | me |
| **Mobbin** | How real apps solved a screen. Personal only: it needs an account, and what's searched goes to Mobbin. | me |
| **Claude Code plugins** | `emil` for motion and polish, `interfaces` for layout, color, type and wording, `frontend-design` for a look that isn't a template, and `typescript-lsp` for finding type errors. | resync |
| **Other people's skills** | `gh` for GitHub, `react-best-practices`, `shadcn`, `chrome-devtools-cli`, `debug-optimize-lcp` for slow pages, `hex` and `hex-annotate`. [Where each comes from](resync.md#third-party-skills). | resync |

## Search and making things

| Tool | What it's for | Set up by |
| --- | --- | --- |
| **Parallel** | Web search and page reading for sessions. Free, with no sign-in. Personal only, since every search goes to Parallel. At work and for private questions, sessions use Claude's own search. | me |
| **Blender** | Pictures, clips and 3D models that a session builds from code. Only set up on Windows so far. | me |
| **[next-template](https://github.com/tommyxchow/next-template)** | What a new web project starts from: Next.js, React, TypeScript, Tailwind and shadcn/ui, ready for Vercel or Cloudflare. [The full list](https://github.com/tommyxchow/next-template#stack). | nothing to set up |

## By hand on a new computer

In this order. From step 3 on, a session can help with the rest.

1. **The basics.** On a Mac, [Homebrew](https://brew.sh). On Windows, [Git](https://git-scm.com/downloads/win) and Developer Mode (Settings > System > For developers).
2. **[Claude Code](https://code.claude.com/docs/en/setup)**, signed in with my claude.ai account.
3. **This repo:** [clone it](../README.md#install), open it in Claude Code and say **resync**. Run the install lines it prints, then `gh auth login`. Open a new terminal after `bun` is in, before the `bun add -g` lines.
4. **[Herdr](https://github.com/herdrdev/herdr-app#install).** On a Mac that's `brew install --cask herdr-app`. Open it, then say **resync** again for my panels.
5. **Claude Code's dictation.** Type `/voice hold` once in Herdr and allow the microphone. [If nothing asks](https://code.claude.com/docs/en/voice-dictation#terminal-not-listed-in-macos-microphone-settings), its docs have the fix.
6. **Chrome:** add the [Claude in Chrome extension](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn), sign in, and turn it on by default in `/chrome`. For `chrome-devtools`, turn on the switch at `chrome://inspect/#remote-debugging`, and press Allow when Chrome asks.
7. **Search, personal only:** `claude mcp add --transport http --scope user parallel https://mcp.parallel.ai/mcp`
8. **Sign-ins that are left:** `opencode auth login` only for a provider this computer has a plan for, and the Claude app on my phone.
9. **Windows Terminal,** only if I use OpenCode in it: [five shortcuts](../README.md#what-gets-linked) to paste into its settings.
10. **claude.ai and grok.com:** paste in [the short rules](../.claude/CLAUDE.web.md).
11. **When I need them:** [VS Code](https://code.visualstudio.com/download), [Flutter](https://docs.flutter.dev/install), [Ghostty](https://ghostty.org/download), [Blender](https://www.blender.org/download/), [Mobbin](https://mobbin.com/mcp) (personal only), and `docs-backup on <owner/repo>` for a daily copy of my docs, memory notes, activity log and HQ's notes, never on a work computer.
    - **[Hex](https://github.com/anomalyco/hex), to dictate everywhere with my words.** On a Mac that's `brew install --cask anomalyco/tap/hex`. Finish its own setup, then say **resync** for my settings and words. On a Mac it asks for Microphone, and for Screen Recording the first time I use Annotate. From macOS 27.3 it also asks for [System & App Protection Override](https://support.apple.com/en-us/149699), which was Accessibility before, and Hex 3.9.1 only finishes its setup with the full one, **Bypass System Protections**, [not with chosen apps](https://github.com/anomalyco/hex/issues/4233). That gives it full control of the Mac.
