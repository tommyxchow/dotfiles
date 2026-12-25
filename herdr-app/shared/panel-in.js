// What this copy of the shared files was loaded for, as "tc-side", since each panel has its own.
export const panelIn = (stack) => /mods[\\/](tc-[a-z]+)/.exec(String(stack ?? ""))?.[1] ?? "?";
