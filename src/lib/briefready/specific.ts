import { leftOut } from "./stance";
import type { FieldId, Item, Question } from "./types";
import { bringsUp, locateAll, tokens } from "./verifier";

/* The model suggests questions about this project ("What happens when someone cancels?"). Code decides which ones may be asked. */

export const MAX_SPECIFIC = 3;
export type Proposal = { about: string; text: string };

/** The checklist already asks these, in one place and in the right order. */
const CHECKLIST_TOPIC =
  /\bbudget\b|\bhow much (?:can|do|would|are) you\b|\b(?:deadline|launch date|go live|need (?:it|this|the (?:web)?site) (?:live|ready|by))\b|\b(?:which|what|how many) (?:web )?pages\b|\bdomain\b|\bhosting\b|\brounds? of\b|\brevisions?\b|\b(?:web)?sites? you like\b|\bbrand(?:ing)? colou?rs?\b|\blogo\b|\bwho will (?:provide|supply|send|give) .*\b(?:photos?|images?|text|content)\b|\b(?:updates?|maintains?|look after) the (?:web)?site\b|\bpayment methods?\b|\bwhich methods\b/i;
/** A question may ask about a feature. It may not promise one. */
const PROMISE = /\b(?:i|we)(?:'ll| will| have| can) (?:add|build|include|set up|create|make|give)\b|\bas (?:agreed|confirmed|discussed)\b|[₹$€£]/i;
const ASKS = /^(?:[^?]{0,70},\s*)?(?:should|can|could|do|does|did|will|would|who|whom|what|when|where|which|how|is|are|if)\b/i;

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const numbers = (s: string) => [
  ...(s.match(/\d+/g) ?? []),
  // "one" and "two" are ordinary words in a question. The rest are amounts.
  ...(s.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => NUMBER_WORDS.indexOf(w)).filter((n) => n > 2).map(String),
];

/** Words every question has. What is left is what the question is really about. */
const FILLER = new Set(
  ("how what who whom which when where why do does did will should can many much people person someone anyone once " +
    "after before if then want like site website business specific particular exactly kind type way work").split(" ").flatMap((w) => tokens(w)),
);
const subject = (s: string) => [...new Set(tokens(s).filter((w) => !FILLER.has(w)))];

/** Nothing in the question goes beyond what this point already says. */
function answeredBy(question: string, point: string): boolean {
  const known = new Set(tokens(point));
  return subject(question).every((w) => known.has(w));
}

/** "How many events?" when the client wrote "12 events", or "How many can join a batch?" after "max 8 per batch". */
function asksKnownCount(question: string, request: string, items: Item[]): boolean {
  if (!/\bhow many\b/i.test(question)) return false;
  const about = subject(question);
  if (items.some((i) => i.status === "confirmed" && /\d/.test(i.text) && tokens(i.text).some((w) => about.includes(w)))) return true;
  const noun = question.match(/\bhow many (?:different |total )?([\p{L}]+)/iu)?.[1];
  if (!noun) return false;
  const [want] = tokens(noun);
  return [...request.matchAll(/\d+\s+(?:[\p{L}]+\s+)?([\p{L}]+)/gu)].some((m) => tokens(m[0]).includes(want));
}

function alike(a: string, b: string): boolean {
  const [x, y] = [subject(a), subject(b)];
  const same = x.filter((w) => y.includes(w)).length;
  return same > 0 && same / Math.min(x.length, y.length) >= 0.67;
}

/** Ruled out, put off, or said both ways. Until the client settles it, nobody should ask how it works. */
const refusals = (items: Item[]) => items.filter((i) => (i.status === "confirmed" && leftOut(i)) || (i.status === "unclear" && i.doubt === "mixed"));

/** True when the text suggests something the client ruled out or put off. */
export function suggestsExcluded(text: string, items: Item[]): boolean {
  return refusals(items).some((i) => bringsUp(text, i.text, true));
}

/** "For my gym" names a business, not a feature. Asking about class booking there would be selling, not clarifying. */
const ANCHORS: FieldId[] = ["features", "payments", "pages", "other"];
const overlaps = (a: Item["span"], b: Item["span"]) => !!a && !!b && a[0] < b[1] && b[0] < a[1];

/** Keeps the suggestions that are tied to something the client asked for and still open. Best first, as the model ranked them. */
export function pickSpecific(proposals: Proposal[], request: string, items: Item[], planned: Question[]): Question[] {
  const picked: Question[] = [];
  for (const p of proposals) {
    if (picked.length === MAX_SPECIFIC) break;
    const text = p.text.trim();
    if (text.length < 12 || text.length > 160 || !text.endsWith("?") || text.indexOf("?") !== text.length - 1) continue;
    if (!ASKS.test(text) || PROMISE.test(text) || CHECKLIST_TOPIC.test(text)) continue;

    // It must hang on the client's own words, and on a point we show, so it can follow that point later.
    const spans = locateAll(request, p.about);
    const anchor = items.find((i) => i.status !== "missing" && ANCHORS.includes(i.field) && !i.doubt && !leftOut(i) && spans.some((s) => overlaps(s, i.span)));
    if (!anchor) continue;

    if (!numbers(text).every((n) => numbers(request).includes(n))) continue;
    if (suggestsExcluded(text, items)) continue;
    if (items.some((i) => i.status === "confirmed" && answeredBy(text, i.text)) || asksKnownCount(text, request, items)) continue;
    if ([...picked, ...planned].some((q) => alike(q.text, text))) continue;
    picked.push({ id: `about-${anchor.id}-${picked.length}`, field: anchor.field, text, blocking: true });
  }
  return picked;
}

/** Project questions first, then everything that changes price or date, then the rest while there is room. */
export function combine(specific: Question[], planned: Question[], max: number): Question[] {
  const must = planned.filter((q) => q.blocking);
  const room = Math.max(0, max - must.length);
  const first = specific.slice(0, room);
  // Project questions replace weaker ones. They only make the list longer when it was short.
  const size = Math.min(max, Math.max(planned.length, must.length + first.length));
  return [...first, ...must, ...planned.filter((q) => !q.blocking).slice(0, size - must.length - first.length)];
}

/** After the freelancer changes a point, hide a project question that no longer fits it. Undoing the change brings it back. */
export function stillFits(q: Question, items: Item[]): boolean {
  const anchor = q.id.match(/^about-(.+)-\d+$/)?.[1];
  if (!anchor) return true;
  const point = items.find((i) => i.id === anchor);
  if (!point || point.status === "missing" || leftOut(point)) return false;
  return !suggestsExcluded(q.text, items) && !items.some((i) => i.source === "user" && i.status === "confirmed" && i.text.trim() && answeredBy(q.text, i.text));
}
