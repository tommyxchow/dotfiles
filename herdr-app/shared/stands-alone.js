// Whether some words make sense by themselves to someone who wasn't there: a whole sentence, not the start of a message cut loose from what
// it was about. "In your rules since 9:25am", "Two sheets, with every icon on its line" and "I've finished reading, so this is the report"
// don't. It can't judge whether a sentence says anything worth knowing, and in doubt it says no, since a scrap costs the reader more than one
// line less: what's left out is still in Activity, and HQ is asked to say it again (day-told.js). Calls nothing of Herdr's.

import { isHow } from "./gist.js";

const LEAST = 3; // Fewer words than this are a label.
// What only goes on from something said before it, or answers it.
const LEANS =
    /^(?:it|its|it['’]s|they|them|these|those|this|that|both|neither|all of|yes|no|not|none|nothing|already|done|also|and|but|so|or|there|i|i['’]\w+|we|my|read|fixed|tried|any of|the fix|other|others|one of)\b(?! (?:type|one|column|row|press|word|key|way|thing)\b)/i,
  // "Every page was gone through for it" ends on what nobody named.
  POINTS_BACK = /\b(?:for|with|about|of|through|after) (?:it|them|this|that|those)$|\bsays? so(?:$|,)/i,
  // That something is there, and not what it does: "Five checks are on", "The long-doc fixes are live and fine".
  ONLY_THERE = /\b(?:is|are) (?:now )?(?:live|on|in|here|out|ready)(?: and \w+)?(?: on this (?:PC|Mac|computer))?$/i,
  // A question or a request by its number, which nobody knows by heart: "474a", "what 525 does".
  BY_NUMBER = /\b\d{3}[a-g]\b|\b\d{3} (?:does|lets|follows|says|covers|asked)\b/;
export const isByNumber = (words) => BY_NUMBER.test(words);
// What happened to the work, or to a check of it, and not what's different now.
const ON_THE_WORK =
  /\b(?:tests?|checks?|reviews?|reviewers?|critics?) (?:passed|failed|ran|approved)\b|\b(?:is|are|was|were) (?:written|sorted|approved|put right|gone (?:over|through))\b|\bput right$/i;

// The verbs that say what something does. A sentence has one of these as said of something, or is what the reader can do, like "Press a dot to see
// the change". New ones go in here: a sentence without any is taken for a scrap.
const IS =
    /\b(?:is|are|was|were|has|have|had|can|can['’]t|cannot|could|will|won['’]t|would|must|may|should|does|do|did|\w+n['’]t|\w+['’](?:s|re|ll|ve) (?:now|not|no|in|on|a|the|\w+ed)|says?|said|went|came|got|held|stood|left|kept|made|lost|found|grew|fell|began|took|gave|ran|broke|told|showed)\b/i,
  DOES =
    "add agree align animate answer appear apply arrive ask bring build carry catch change check choose clear click close collapse come compare copy count cover cut decide default delete describe disappear do download drag draw drive drop ease end enlarge exit expand explain export fade fall feel fill filter find finish fit flip focus fold follow gain get give glow go group grow guess handle happen hear help hide hold ignore include jump keep know land last lead leave let light line link list load look lose make mark match mean measure meet merge move name need notice offer open pause pick play point post press print put reach read recognize record remember remove repeat replace report rest restore return round run save say scale scroll search see select send separate set share shorten show shrink sign sit skip slide slow sort speak speed spread stack stand start stay step stop store support survive swap switch sync take teach tell tile track try turn type undo unfold update use wait wake warn watch wear work wrap write zoom",
  // As someone says it of one thing, "opens", or of several, "open".
  forms = DOES.split(" ").flatMap((verb) => [
    verb,
    /(?:s|x|z|ch|sh|o)$/.test(verb) ? `${verb}es` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : `${verb}s`,
  ]),
  VERBS = new Set(forms),
  // Words that are as often a thing as something done, "one line" and "two marks", so they count only as said of one, "marks", after no number.
  THINGS =
    /\b(?:a|an|the|one|two|three|four|five|its|your|each|every|of|with|no|and|\d+|new|small|large) (?:\w+ing )?$/i;
function hasVerb(words) {
  if (IS.test(words)) return true;
  for (const { 0: word, index } of words.matchAll(/[\p{L}]+/gu))
    if (VERBS.has(word.toLowerCase()) && !THINGS.test(words.slice(0, index))) return true;
  return false;
}

export function standsAlone(words) {
  const said = (words ?? "").trim();
  return (
    said.split(/\s+/).length >= LEAST &&
    !/(?:\?|…|\.{3}|[:,;])$/.test(said) &&
    !LEANS.test(said) &&
    !POINTS_BACK.test(said.replace(/\.$/, "")) &&
    !ONLY_THERE.test(said.replace(/\.$/, "")) &&
    !isByNumber(said) &&
    !ON_THE_WORK.test(said) &&
    !isHow(said) &&
    hasVerb(said)
  );
}
