// Which character an agent is (agent-animals.js), as the sidebar has written it down, and how that stands with its task's name wherever a session is
// named: the task first, since that's what's looked for, with the character quiet beside it. "Round the totals  Wolf in billing".
//
// NAME_FIRST turns that round, so the two can be compared: `herdr-app do tc-docs.names=first`, and `names=task` puts it back. It goes with
// everything under `isNameFirst` once one of them is picked.

import { called, isHq } from "./session-name.js";
import { inProject } from "./projects.js";
import { read, terminals, write } from "./one-read.js";
import { HQ_ANIMAL, WAS_WORN, WHICH_ANIMAL, breedOf, characterOf, coatOf, thingOf } from "./agent-animals.js";
import { spaced } from "./spaced.js";

// Which animal each session is, as the sidebar wrote it down: { address: animal }.
export const animalsNow = () => read(WHICH_ANIMAL) ?? read(WAS_WORN);

const NAME_FIRST = "tc.names.first";
export const isNameFirst = () => Boolean(read(NAME_FIRST));
export const putFirst = (first) => write(NAME_FIRST, first);

// What a session is, "wolf", or "blackcat" for a cat with that coat, or HQ its dragon, and "Wolf" or "Dog" for who that is, or null for one that isn't any of them: HQ, one past the last animal, and
// one that has closed. HQ runs like any other session for a moment before it says it's HQ, so what's written down can still have it as one of them.
export const animalAt = (address) =>
  !address
    ? null
    : isHq(terminals().find((k) => k.address === address))
      ? HQ_ANIMAL
      : coatOf(thingOf(animalsNow()?.[address]), address);
export const whoIs = (address) => characterOf(animalAt(address));
// The same for its card, where a dog is "Golden retriever".
export const breedAt = (address) => breedOf(animalAt(address));

// Its program with which animal it is, for the picture beside its name (program-mark.js), so a session has one wherever it's named. What's past is
// told with the plain one, as in Activity: a character has many tasks over time.
export function withAnimal(program, address) {
  const animal = program ? animalAt(address) : null;
  return animal ? { ...program, animal } : program;
}
// The same for what's past, where all there is of a session is its name. HQ is always HQ, so that one is still its dragon,
// but not where `its`, the session of that name that runs now, is another one.
export const withPastAnimal = (program, name, its = null) =>
  program && name?.toLowerCase() === "hq" && (!its || isHq(its)) ? { ...program, animal: HQ_ANIMAL } : program;

// A session's two names in the order they're read, as { lead, quiet }, and `quiet` null for one with no character. One `written` by hand, as a
// tab's can be, stays as it is and leads either way round.
export function namesOf(name, address, written = false) {
  const task = written ? name : called(name, address),
    who = whoIs(address);
  return who && !written && isNameFirst()
    ? { lead: who, quiet: task, isTurned: true }
    : { lead: task, quiet: who, isTurned: false };
}
// The quiet words after it: "Wolf in billing". `whole` and `usual` are as `inProject` has them.
export const besides = (quiet, project, whole = false, usual = null) =>
  [quiet, inProject(project, whole, usual)].filter(Boolean).join(" ");
// Both names in one line of quiet words, where they can't have a color each: "Nav flicker", then "Wolf in billing".
export const inLine = spaced;
