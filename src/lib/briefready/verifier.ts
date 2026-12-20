import { decision } from "./checklist";
import { findVague, type VagueHit } from "./rules";
import { NEGATION, isNegative, readStance, statements } from "./stance";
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

export function tokens(s: string): string[] {
  const words = s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    // Every way of saying no is one word here, so a claim can't drop it or add it.
    .replace(new RegExp(NEGATION.source, "gi"), " no ")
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

/* ---------- The same thing, asked for and ruled out ---------- */

/** Different words for one thing, so "no online payments" can be checked against "pay through Razorpay". */
const SAME_THING = [
  /\bonline pay(?:ments?|ing)?\b|\bpay(?:ing|ments?)? online\b|\bpayment gateway\b|\brazorpay\b|\bstripe\b/i,
  /\blog-?\s?ins?\b|\bsign-?\s?ins?\b|\b(?:an|any|user|customer) accounts?\b/i,
];
const FOR_STAFF = /\b(?:admin|staff|owner|teacher|manager|team)\b/i;
const TIMING = new Set(["now", "launch", "later", "first", "version", "phase", "abhi", "moment", "right", "maybe", "system", "option", "feature", "deadline"]);

/** What a refusal is about: "We don't need a blog for now" → blog. */
const refused = (text: string) =>
  statements(text)
    .filter((p) => isNegative(p.text))
    .map((p) => ({ text: p.text, words: tokens(p.text).filter((w) => w !== "no" && !TIMING.has(w)) }));

/** Does `text` bring up something that `refusal` rules out? Loose also counts the words apart: "pay a deposit online". */
export function bringsUp(text: string, refusal: string, loose = false): boolean {
  const have = new Set(tokens(text));
  return refused(refusal).some(({ text: no, words }) => {
    if (FOR_STAFF.test(no) !== FOR_STAFF.test(text)) return false;
    const thing = SAME_THING.find((re) => re.test(no));
    if (thing?.test(text)) return true;
    return (!thing || loose) && words.length > 0 && words.every((w) => have.has(w));
  });
}

/** True when the rest of the message says the opposite of these words. */
function contradicted(request: string, span: Span, field: FieldId, negative: boolean): boolean {
  const words = request.slice(...span);
  return statements(request).some((p) => {
    if (p.span[0] < span[1] && span[0] < p.span[1]) return false;
    const there = readStance(request, field, p.span);
    if (negative) return there.kind === "yes" && request[p.span[1]] !== "?" && bringsUp(p.text, words);
    return there.kind === "no" && there.clear && bringsUp(words, p.text);
  });
}

/* ---------- Verdict ---------- */

export type Verdict =
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "unsupported"; span: Span; quote: string; words: string[] }
  | { ok: true; status: Extract<Status, "confirmed" | "unclear">; span: Span; quote: string; /** What to show. A refusal is always in the client's own words. */ text: string; why: string | null; doubt: Item["doubt"]; offTopic: boolean };

/**
 * The only function allowed to produce "confirmed".
 * `request` may be the masked text: offsets are the same as in the original.
 */
export function verify(request: string, claim: { field: FieldId; text: string; quote: string }): Verdict {
  const spans = locateAll(request, claim.quote);
  if (spans.length === 0) return { ok: false, reason: "not-found" };
  const stances = spans.map((s) => readStance(request, claim.field, s));
  const at = Math.max(0, stances.findIndex((s) => s.kind !== "yes"));
  const stance = stances[at];
  // A refusal or a later plan is judged with its "no" or "phase two" included, never on the words beside it.
  const span = stance.kind === "later" || (stance.kind === "no" && stance.clear) ? stance.span : stance.kind === "yes" ? withOnly(request, spans[at]) : spans[at];
  const quote = request.slice(...span);

  const words = unsupportedWords(claim.text, quote, claim.field);
  if (words.length > 0) return { ok: false, reason: "unsupported", span, quote, words };

  const evidence = decision(claim.field)?.evidence;
  const settles = !evidence || evidence.test(quote);
  const unclear = (why: string, doubt: Item["doubt"] = null, offTopic = false): Verdict =>
    ({ ok: true, status: "unclear", span, quote, text: doubt ? quote : claim.text, why, doubt, offTopic });
  const mixed = () => unclear("The client asks for this in one place and rules it out in another.", "mixed", !settles);

  if (stance.kind !== "yes" && stances.some((s) => s.kind === "yes")) return mixed();
  if (stance.kind === "maybe") return unclear(`The client isn't decided ("${stance.word}").`, "maybe");
  if (stance.kind === "no" && !stance.clear) return unclear(`The client seems to rule this out ("${stance.word}"). Check before you leave it out.`, "no", !settles);
  if (stance.kind !== "later" && contradicted(request, span, claim.field, stance.kind === "no")) return mixed();

  const vague: VagueHit | undefined = stance.kind === "yes" ? findVague(quote)[0] : undefined;
  if (vague) return unclear(vague.why);

  if (!settles) return unclear("These words are in the request, but they don't settle this decision.", null, true);
  if (stance.kind === "no" && claim.field === "payments") {
    const whole = withHowTheyPay(request, span);
    const words = request.slice(...whole);
    return { ok: true, status: "confirmed", span: whole, quote: words, text: words, why: null, doubt: null, offTopic: false };
  }
  const asClaimed = stance.kind === "yes" && span[0] === spans[at][0] && span[1] === spans[at][1];
  return { ok: true, status: "confirmed", span, quote, text: asClaimed ? claim.text : quote, why: null, doubt: null, offTopic: false };
}

/** "Pay at the studio, no online payments" is one decision. Keep both halves, even when the model quotes only the no. */
function withHowTheyPay(request: string, span: Span): Span {
  const before = statements(request).filter((p) => p.span[1] <= span[0]).pop();
  if (!before || !/^\s*(?:,|and|aur)\s*$/i.test(request.slice(before.span[1], span[0]))) return span;
  // A method the site has to support stays a point of its own.
  const ownPoint = /\b(?:cash on delivery|cod|upi|gpay|cards?)\b/i.test(before.text);
  const paysThere = decision("payments")!.evidence!.test(before.text) && readStance(request, "payments", before.span).kind === "yes";
  return paysThere && !ownPoint && before.text.split(/\s+/).length <= 8 ? [before.span[0], span[1]] : span;
}

/** "Only cash on delivery" says more than "cash on delivery". Keep the word. */
function withOnly(request: string, [start, end]: Span): Span {
  const before = request.slice(0, start).match(/(?<!\bnot )\bonly\s+$/i)?.[0].length ?? 0;
  const after = request.slice(end).match(/^\s+only\b(?=\s*(?:[.,!;\n]|$))/i)?.[0].length ?? 0;
  return [start - before, end + after];
}
