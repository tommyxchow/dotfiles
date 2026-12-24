# Driving a browser with `chrome-devtools`

Read this before the first `chrome-devtools` command, as the global instructions say. Everyday browsing on my signed-in sites is Claude in Chrome's job, and this one is for a page that is slow, broken, or being built. The `chrome-devtools-cli` skill lists the commands. Where it leaves out `--sessionId` or says to run `list_pages`, this file wins.

`--sessionId` picks the browser, and it goes on every command:

| `--sessionId` | Browser |
|---|---|
| your own session's id, `$CLAUDE_CODE_SESSION_ID` in Claude Code, or a UUID you make once | a clean one with no window and no sign-ins, started by the first command |
| `cafe` | my own Chrome, signed in, through one connection every session shares |

Leaving it out gets a clean browser too, though one other sessions may share, so a forgotten id never lands in my Chrome.

## A clean browser

`new_page <url>` prints the page number the other commands take. When you finish, run `chrome-devtools stop --sessionId <id>`, which closes that browser. Never pass `--autoConnect` here.

## My Chrome

Connect with this, which does nothing when the connection is already up:

```bash
chrome-devtools status --sessionId cafe | grep -q -- --auto-connect || (cd ~ && chrome-devtools start --sessionId cafe --autoConnect)
```

It runs from the home folder because the helper it starts outlives your session. Never run `start` or `stop` on `cafe` any other way, since either one costs me a new Allow and cuts off the sessions using it.

- **Work in a tab of your own.** This opens one behind mine and prints only its number, which you pass to every command after it, or the error when it fails:

  ```bash
  chrome-devtools new_page <url> --background true --sessionId cafe --output-format json | jq 'if type == "array" then . else .pages[] | select(.selected).id end'
  ```

- **Never print my open tabs.** Any command that opens, moves, resizes, or closes a tab, or answers a dialog, replies with every tab I have open. Add this to each of those, which drops the tabs and keeps the result, since a page that failed to load says so only there and still exits 0:

  ```bash
  --output-format json | jq 'del(.pages?, .extensionPages?, .extensionServiceWorkers?)'
  ```

  Skip `list_pages` and `select_page`, which have nothing else to say.
- **Close your tab when you finish**, with `close_page <number>`, and leave the connection up.

## When Chrome asks

Chrome asks me to allow the connection the first time and again after it restarts. The first command that needs the page then waits up to 60 seconds for me. So right before a first connection, say in one plain line that Chrome is about to ask and I should press Allow.

- **"timed out … waiting for the browser connection"** means I didn't answer. Don't run the command again, though the message says it will retry, since every try can put up another prompt. Ask me once, "Chrome needs you to press Allow so I can use it. Tell me when you're there and I'll try again", and wait for my answer. An `hq` worker puts that in its report instead.
- **"Could not connect to Chrome"** means Chrome is closed, I turned the request down, or the switch at `chrome://inspect/#remote-debugging` is off. Tell me that instead, and don't run it again until I answer.
