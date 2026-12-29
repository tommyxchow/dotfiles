// One person's history for one comment. No imports from Docs or the host.
// Until an edit is accepted or cancelled, both the saved words and the
// writer's latest draft must be reachable. Remove moves them together to
// Undo; only letting that Undo go gives them up.
export function historyOf(kind) {
  const saved = ["saved", "sent", "legacy", "editing"].includes(kind) ? "Saved" : null;
  return {
    accepted: saved,
    words: kind === "mark" ? "Not this" : kind === "editing" ? "Unfinished" : saved,
    mark: kind === "mark",
    owner: kind === "mark" ? 0 : null,
    pending: [],
    received: [],
    delivered: kind === "sent" ? saved : null,
    recoverable: [[], []],
    reasons: [[], []],
  };
}

export function toSend(history) {
  // Only Remove can take the saved words away. An empty box has no
  // replacement to offer, regardless of how the writer emptied it.
  const words = history.words ?? history.accepted;
  return words === history.delivered || history.pending.includes(words) || history.received.includes(words)
    ? null
    : words;
}

export function inbox(h) {
  return !h.words || h.accepted === h.words || (h.mark && h.words === "Not this" && !h.accepted) ? toSend(h) : null;
}

export function toRecover(history, who) {
  return history.words || history.accepted ? null : history.recoverable[who].at(-1);
}

export function did(h, { action, who, words }, stop) {
  switch (action) {
    case "open":
      h.words ??= h.accepted;
      break;
    case "letters then other cancel":
      // The other editor cancels only what it saw before this addition.
      h.words = h.accepted + words;
      break;
    case "letters":
      h.words = ((h.words ?? "") + words).trim();
      break;
    case "type":
      h.words = words.trim() || null;
      break;
    case "backspace":
    case "cut and mistype":
    case "clear":
      h.words = null;
      break;
    case "leave":
      if (h.mark && h.words === "Not this" && h.owner === who) h.accepted = h.words;
      h.words ??= h.accepted;
      break;
    case "add":
    case "close":
      if (stop) break;
      h.words ??= h.accepted;
      h.accepted = h.words;
      break;
    case "cancel":
      // A reason typed after the mark went is a separate comment on Undo.
      if (h.mark && h.delivered === "Not this" && h.accepted === "Not this" && h.words && h.words !== h.accepted)
        h.reasons[who].push(h.words);
      if (!h.accepted && !h.recoverable[who].length && h.words)
        h.recoverable[who].push({ accepted: h.words, words: h.words });
      h.words = h.accepted;
      break;
    case "old cancel":
      h.words = h.accepted;
      break;
    case "old remove":
      // The outgoing window owns the Undo and has gone away.
      h.words = h.accepted = null;
      break;
    case "remove":
      h.recoverable[who].push({ accepted: h.accepted, words: h.words });
      h.accepted = h.words = null;
      break;
    case "undo":
      if (!toRecover(h, who)) break;
      Object.assign(h, h.recoverable[who].pop());
      if (h.received.includes(h.accepted)) h.delivered = h.accepted;
      break;
    case "inbox":
    case "send":
    case "queue":
      if (stop) break;
      {
        const taken = action === "inbox" ? inbox(h) : toSend(h);
        if (action !== "inbox") {
          if (h.words) h.accepted = h.words;
          else h.words = h.accepted;
        }
        if (!taken) break;
        if (action === "queue") h.pending.push(taken);
        else {
          h.received.push(taken);
          h.delivered = h.accepted = taken;
        }
      }
      break;
    case "failed":
      h.pending.shift();
      break;
    case "late":
    case "reverse": {
      const received = action === "late" ? h.pending.shift() : h.pending.pop();
      h.received.push(received);
      if (received === h.accepted) h.delivered = received;
      break;
    }
    case "reopen":
      did(h, { action: "leave", who });
      if (!stop) did(h, { action: "reload", who });
      break;
    case "revisit": // This window left the doc without an editor of its own.
    case "other account":
    case "reload":
      if (who === h.owner) h.owner = null;
      h.reasons[who] = [];
      h.recoverable[who] = [];
      break;
    case "restart":
    case "reload both":
      h.owner = null;
      h.reasons = [[], []];
      h.recoverable = [[], []];
      break;
  }
}
