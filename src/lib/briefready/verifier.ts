import { decision } from "./checklist";
import { findVague, type VagueHit } from "./rules";
import type { FieldId, Item, Span, Status } from "./types";

/* ---------- Check 1: does the quote exist in the request? ---------- */

const isWord = (c: string | undefined) => !!c && /[\p{L}\p{M}\p{N}]/u.test(c);

/** Ignore only case, runs of whitespace and curly-versus-straight quotes. Keep a map back to the original. */
function normalise(s: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let gap = false;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/\s/.test(c)) {
      gap = text.length > 0;
      continue;
    }
    if (gap) {
      text += " ";
      map.push(i - 1);
      gap = false;
    }
    if (c === "\u2018" || c === "\u2019") c = "'";
    if (c === "\u201c" || c === "\u201d") c = '"';
    const low = c.toLowerCase();
    text += low.length === 1 ? low : c;
    map.push(i);
  }
  return { text, map };
}

/** "5 lakhs" inside "1.5 lakhs", or "12 pages" inside "10-12 pages", is a different number. */
const cutsNumberBefore = (before: string, needle: string) => /^\d/.test(needle) && /\d\s?(?:[.,/–-]|to)\s?$/.test(before);
const cutsNumberAfter = (after: string, needle: string) =>
  /\d$/.test(needle) && /^(?:[.,/]\d|\s?(?:–|-|to)\s?\d|\s?(?:k|lakhs?|lacs?|thousand|hazaar|crores?)\b)/.test(after);

/** Every place the quote appears as whole words and whole numbers. */
export function locateAll(request: string, quote: string): Span[] {
  const hay = normalise(request);
  const needle = normalise(quote.trim().replace(/^["'\u2018\u201c]+|["'\u2019\u201d]+$/g, "")).text;
  if (!needle) return [];
  const out: Span[] = [];
  for (let at = hay.text.indexOf(needle); at !== -1; at = hay.text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    const cutsStart = isWord(needle[0]) && isWord(hay.text[at - 1]);
    const cutsEnd = isWord(needle[needle.length - 1]) && isWord(hay.text[end]);
    const cutsNumber = cutsNumberBefore(hay.text.slice(Math.max(0, at - 6), at), needle) || cutsNumberAfter(hay.text.slice(end, end + 12), needle);
    if (!cutsStart && !cutsEnd && !cutsNumber) out.push([hay.map[at], hay.map[end - 1] + 1]);
  }
  return out;
}

/* ---------- Check 2: do the quoted words support the claim? ---------- */

const STOP = new Set(
  ("a an the and or of to for in on at by with from as is are be been will would should must can could may " +
    "we i you they he she it its our my your their this that these those there here so also just please " +
    "need needs needed want wants wanted require requires required like include includes including have has having " +
    "client customer customers user users visitor visitors provide provides provided supply " +
    "website site web able allow allows using use per via up all any both each ka ki ke ko hai hain chahiye mein se aur " +
    "venam vendi oru ente njangalude").split(" "),
);

/** Each group means the same thing in a client message. Kept small and literal on purpose. */
const SYNONYMS: string[][] = [
  ["photo", "image", "picture", "pic"],
  ["text", "content", "copy", "writeup"],
  ["pay", "payment", "paisa"],
  ["order", "ordering"],
  ["book", "booking", "appointment", "reservation"],
  ["shop", "store", "dukaan", "kada"],
  ["ecommerce", "e-commerce"],
  ["login", "signin", "log-in", "sign-in"],
  ["form", "enquiry", "inquiry"],
  ["budget", "cost", "price"],
  ["deadline", "live", "launch", "ready", "before", "within", "tak"],
  ["2", "two", "do"], ["1", "one", "ek"], ["3", "three", "teen"], ["4", "four", "char"],
  ["5", "five", "paanch"], ["6", "six"], ["7", "seven"], ["8", "eight"], ["9", "nine"], ["10", "ten"],
  ["day", "din"], ["week", "hafte"], ["month", "mahine"],
  ["rupee", "rs", "inr", "₹"],
  ["home", "homepage"],
];

function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

const canonical = new Map<string, string>();
for (const group of SYNONYMS) for (const w of group) canonical.set(stem(w), stem(group[0]));

function tokens(s: string): string[] {
  const words = s
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/₹/g, " ₹ ")
    .replace(/(\d)(k)\b/g, "$1000")
    .match(/₹|[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*|\d+(?:\.\d+)?/gu);
  return (words ?? []).filter((w) => !STOP.has(w)).map((w) => canonical.get(stem(w)) ?? stem(w));
}

/** Words naming the decision itself ("Deadline: 15 January") are labels, not claims. */
function labelTokens(field: FieldId): Set<string> {
  return new Set(tokens(decision(field)?.label ?? ""));
}

/** Claim words that the quote does not contain. An empty list means the claim is supported. */
export function unsupportedWords(claim: string, quote: string, field: FieldId): string[] {
  const have = new Set(tokens(quote).flatMap((t) => [t, ...t.split("-")]));
  const label = labelTokens(field);
  return tokens(claim).filter(
    (t) => !have.has(t) && !label.has(t) && !t.split("-").every((p) => have.has(p)),
  );
}

/* ---------- Negation and conditions around the quote ---------- */

export const NEGATION = /\b(?:don'?t|doesn'?t|didn'?t|do not|does not|not|no|never|without|won'?t|can'?t|cannot|isn'?t|aren'?t|nahi+|nahin|mat|venda|vendaa|illa)\b/i;
const CONDITION = /\b(?:maybe|may be|perhaps|possibly|probably|might|later|if possible|if|not sure|unsure|thinking (?:of|about)|someday|eventually|optional|shayad|baad mein|pinneed(?:u)?|pinne (?:mathi|cheyyam|nokkam)|or something|something like|whenever)\b/i;
/** These contain a negative word but mean yes. */
const NOT_A_NO = /\b(?:don'?t forget|do not forget|don'?t miss|not more than|no more than|not less than|no less than|not later than|no later than|not only|no problem|no doubt|no issues?|no hurry|no rush)\b/gi;
/** After the quote only these undo it: "ordering and no blog" must not cancel "ordering". */
const UNDONE_AFTER = /^(?:(?!\b(?:and|but|aur|lekin|pakshe)\b)[^,])*?\b(?:(?:is|are|was)\s*(?:not|n'?t)|not (?:needed|required|now|yet)|nahi+|nahin|venda|vendaa|maybe|later|if possible|whenever|optional|baad mein|pinneed(?:u)?|pinne (?:mathi|cheyyam|nokkam))\b/i;

/** The sentence part around a span. Commas and "but" end it, so one negated wish doesn't spoil its neighbours. */
function clauseAround(text: string, [start, end]: Span): { before: string; after: string } {
  const breaks = /[.!?;](?=\s|$)|\n|,(?!\d)|\b(?:but|lekin|pakshe|pinne(?! (?:mathi|cheyyam|nokkam)))\b/gi;
  let left = 0;
  let right = text.length;
  for (const m of text.matchAll(breaks)) {
    const to = m.index + m[0].length;
    if (to <= start) left = to;
    else if (m.index >= end) {
      right = m.index;
      break;
    }
  }
  return { before: text.slice(left, start), after: text.slice(end, right) };
}

type Hedge = { word: string; kind: "no" | "maybe" };

function hedge(text: string, span: Span): Hedge | null {
  const around = clauseAround(text, span);
  const clean = (s: string) => s.replace(NOT_A_NO, (m) => " ".repeat(m.length));
  const inside = [clean(text.slice(...span)), clean(around.before)];
  for (const s of inside) {
    const maybe = s.match(CONDITION)?.[0];
    if (maybe) return { word: maybe, kind: "maybe" };
    const no = s.match(NEGATION)?.[0];
    if (no) return { word: no, kind: "no" };
  }
  const after = clean(around.after).match(UNDONE_AFTER)?.[0].trim();
  if (!after) return null;
  return { word: after, kind: CONDITION.test(after) ? "maybe" : "no" };
}

/* ---------- Verdict ---------- */

export type Verdict =
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "unsupported"; span: Span; quote: string; words: string[] }
  | { ok: true; status: Extract<Status, "confirmed" | "unclear">; span: Span; quote: string; why: string | null; doubt: Item["doubt"]; offTopic: boolean };

/**
 * The only function allowed to produce "confirmed".
 * `request` may be the masked text: offsets are the same as in the original.
 */
export function verify(request: string, claim: { field: FieldId; text: string; quote: string }): Verdict {
  const spans = locateAll(request, claim.quote);
  if (spans.length === 0) return { ok: false, reason: "not-found" };
  const span = spans[0];
  const quote = request.slice(...span);

  const words = unsupportedWords(claim.text, quote, claim.field);
  if (words.length > 0) return { ok: false, reason: "unsupported", span, quote, words };

  const evidence = decision(claim.field)?.evidence;
  const settles = !evidence || evidence.test(quote);
  const unclear = (why: string, doubt: Item["doubt"] = null, offTopic = false): Verdict => ({ ok: true, status: "unclear", span, quote, why, doubt, offTopic });

  const hedges = spans.map((s) => hedge(request, s));
  const first = hedges.find((h) => h !== null);
  if (first) {
    if (hedges.includes(null)) return unclear("The client asks for this in one place and takes it back in another.", "mixed", !settles);
    return first.kind === "no"
      ? unclear(`The client seems to rule this out ("${first.word}"). Check before you leave it out.`, "no", !settles)
      : unclear(`The client isn't decided ("${first.word}").`, "maybe");
  }
  const vague: VagueHit | undefined = findVague(quote)[0];
  if (vague) return unclear(vague.why);

  if (!settles) return unclear("These words are in the request, but they don't settle this decision.", null, true);
  return { ok: true, status: "confirmed", span, quote, why: null, doubt: null, offTopic: false };
}
