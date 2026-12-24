// What's copied to be read in a chat: the words, then a line of its own that says where they're from, so a session that gets
// them knows what they are. A path, a branch or a command is copied as it is, since that's typed or run. A doc, a section and
// words picked in one have a line of their own, with the doc's path in it (markdown.js).

export const forChat = (words, from) => `${words.trimEnd()}\n\nFrom ${from}`;
