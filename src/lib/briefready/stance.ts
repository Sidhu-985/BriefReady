import type { FieldId, Span } from "./types";

/* Does the client want this, rule it out, put it off, or not know yet? All code, no model. */

export const NEGATION = /\b(?:don'?t|doesn'?t|didn'?t|do not|does not|did not|not|no|never|without|won'?t|shouldn'?t|wouldn'?t|mustn'?t|can'?t|cannot|isn'?t|aren'?t|nahi+|nahin|mat|venda|vendaa|illa)\b/i;
const CONDITION = /\b(?:maybe|may be|may not|perhaps|possibly|probably|might|later|if possible|if|whether|not sure|unsure|undecided|(?:not|haven'?t|yet to|can'?t) decided?|(?:don'?t|do not) (?:know|think)|no idea|thinking (?:of|about)|someday|eventually|optional|shayad|baad mein|pinneed(?:u)?|pinne (?:mathi|cheyyam|nokkam)|or something|something like|whenever)\b/i;
/** These contain a negative word but mean yes. */
const NOT_A_NO = /\b(?:don'?t forget|do not forget|don'?t miss|not more than|no more than|not less than|no less than|not later than|no later than|not only|no problem|no doubt|no issues?|no hurry|no rush)\b/gi;
/** After the quote only these undo it: "ordering and no blog" must not cancel "ordering". */
const UNDONE_AFTER = /^(?:(?!\b(?:and|but|aur|lekin|pakshe)\b)[^,])*?\b(?:(?:is|are|was)\s*(?:not|n'?t)|won'?t be|not (?:needed|required|necessary|wanted|(?:right )?now|yet)|nahi+|nahin|mat (?:rakhna|rakho|dalna|dalo|karna|karo|lagana)|venda|vendaa|maybe|later|if possible|whenever|optional|baad mein|pinneed(?:u)?|pinne (?:mathi|cheyyam|nokkam))\b/i;

/** "for now", "at launch": the no holds for this version only. */
const FOR_NOW = "(?:for now|for the moment|right now|now|as of now|at launch|at first|at this stage|initially|to (?:start|begin) with|in (?:the )?(?:first|initial) (?:version|phase|stage)|in phase (?:one|1)|abhi(?: ke liye)?|ippol)";
/** "No payments, maybe later": the last words put it off. They don't make the no uncertain. */
const PUT_OFF = /[\s,(–-]+(?:but |and )?(?:(?:maybe|may be|perhaps|probably|possibly)\s+)?(?:(?:we|i)(?:'ll| will| can| may| might)?\s+(?:add|do|consider|think about|look at)\s+(?:it |that |this |them )?)?(?:later(?: on)?|in (?:the )?future|next year|in phase (?:two|2)|baad mein|pinneed(?:u)?)\b\)?/gi;
const PHASE = /\b(?:phase|version|stage)\s*-?\s*(?:two|2|three|3|ii)\b|\b(?:second|next|later) (?:phase|version|stage)\b/i;
const PLANNED = /(?:\bwill|'ll|\bplan(?:ning)? to)\s+(?:\w+\s+)?(?:add|build|include|do|implement|start|introduce|need|want)\b.*\b(?:later(?: on)?|in (?:the )?future|next year)\b/i;

/* ---------- What counts as a clear refusal ---------- */

/** Saying no to these changes what gets built. "No budget" and "no photos" mean something else: the client lacks them. */
const CAN_EXCLUDE: FieldId[] = ["features", "pages", "payments", "maintenance", "other", "hosting"];
const REFUSED = new RegExp(
  [
    // don't need, should not need, isn't required
    "\\b(?:don'?t|doesn'?t|didn'?t|won'?t|wouldn'?t|shouldn'?t|mustn'?t|isn'?t|aren'?t|do not|does not|did not|not|never)\\s+(?:\\w+\\s+){0,2}?(?:needed|required|necessary|wanted|need|require|looking for|have to|include|add|put|use|want(?! to\\b(?! (?:have|include|take|accept|add|use|show))))\\b",
    "\\bno need\\b",
    "\\bno\\b.*\\b(?:needed|required|necessary|wanted)\\b",
    "\\bnot (?:right )?now\\b",
    "\\bnahi+n?\\s+(?:chahiye|chaiye|chahie|rakhna|karna|dalna)\\b|\\b(?:chahiye|chaiye)\\s+(?:hi\\s+)?nahi+n?\\b|\\b(?:zaroorat|jarurat)\\s+nahi+n?\\b|\\bmat\\s+(?:rakhna|rakho|dalna|dalo|karna|karo|lagana)\\b",
    "\\bvendaa?\\b",
  ].join("|"),
  "i",
);
const BARE_NO = /\bno\s+(?!idea|problem|longer|one\b|way|clue|issue|option|proper|plan|time|delay|extra|hidden|matter|more|less|other|such|confusion)\p{L}/iu;
const NO_LOGIN = /\b(?:web ?site|site|page|store)\s+without\b|\bwithout (?:any |a )?(?:log-?\s?in|sign-?\s?(?:in|up)|accounts?)\b/i;
/** "We have no booking system" describes today. It doesn't refuse one. */
const LACKS = /\b(?:there|(?<!\b(?:should|must|can|could|will|to) )(?:have|has|had|having)|got|currently|presently|old|existing|previous|still|because|since)\b/i;
const EXCEPTION = /\b(?:except|unless|apart from|other than|until|till)\b/i;
const WANTS = /\b(?:need|want|should|must|venam|chahiye)\b/i;

const blank = (s: string) => " ".repeat(s.length);
const countNo = (s: string) => s.match(new RegExp(NEGATION.source, "gi"))?.length ?? 0;

/** Same length as the text, so offsets still work. */
function settleWords(text: string): string {
  const t = text.replace(/[\u2018\u2019]/g, "'").replace(NOT_A_NO, blank);
  return t.replace(PUT_OFF, (m, at: number) => {
    const clause = t.slice(0, at).split(/[.!?;\n]|,(?!\d)/).pop() ?? "";
    return NEGATION.test(clause) && !CONDITION.test(clause) ? blank(m) : m;
  });
}

const BREAKS = /[.!?;](?=\s|$)|\n|,(?!\d)|\b(?:but|lekin|pakshe|pinne(?! (?:mathi|cheyyam|nokkam)))\b/gi;

/** The sentence part around a span. Commas and "but" end it, so one negated wish doesn't spoil its neighbours. */
function clauseBounds(text: string, [start, end]: Span): Span {
  let left = 0;
  for (const m of text.matchAll(BREAKS)) {
    const to = m.index + m[0].length;
    if (to <= start) left = to;
    else if (m.index >= end) return [left, m.index];
  }
  return [left, text.length];
}

export type Part = { span: Span; text: string };

/** The message cut into single statements. "and no ..." starts a new one. */
export function statements(text: string): Part[] {
  const cuts = new RegExp(`${BREAKS.source}|\\b(?:and|aur|or)\\b(?=\\s+(?:no|not|don'?t|do not|without)\\b)`, "gi");
  const out: Part[] = [];
  let from = 0;
  const push = (to: number) => {
    const raw = text.slice(from, to);
    const lead = raw.length - raw.trimStart().length;
    if (raw.trim()) out.push({ span: [from + lead, from + raw.trimEnd().length], text: raw.trim() });
  };
  for (const m of settleWords(text).matchAll(cuts)) {
    push(m.index);
    from = m.index + m[0].length;
  }
  push(text.length);
  return out;
}

export const isNegative = (s: string) => NEGATION.test(settleWords(s));

export type Stance =
  | { kind: "yes" }
  | { kind: "maybe"; word: string }
  /** `span` covers the quote, the no and any "for now". `clear` means a plain refusal. */
  | { kind: "no"; word: string; clear: boolean; span: Span }
  /** A firm plan for a later version. */
  | { kind: "later"; span: Span };

function refuses(field: FieldId, part: string, lead: string): boolean {
  if (countNo(part) !== 1) return false;
  if (REFUSED.test(part)) return true;
  if (field === "hosting") return false;
  if (NO_LOGIN.test(part)) return true;
  return BARE_NO.test(part) && !LACKS.test(lead + part.slice(0, part.search(/\bno\b/i)));
}

export function readStance(text: string, field: FieldId, [start, end]: Span): Stance {
  const t = settleWords(text);
  const [left, right] = clauseBounds(t, [start, end]);
  const before = t.slice(left, start);
  const inside = t.slice(start, end);
  const after = t.slice(end, right);
  const undone = after.match(UNDONE_AFTER)?.[0] ?? "";
  const canExclude = CAN_EXCLUDE.includes(field);

  // "We'll add a blog in phase two" is a plan, not a doubt.
  const lead = before.split(/\band\b/i).pop() ?? "";
  const tail = after.split(/\band\b/i)[0];
  const near = lead + inside + tail;
  if (canExclude && !isNegative(near) && !CONDITION.test(near.replace(/\blater\b/gi, blank)) && (PHASE.test(near) || PLANNED.test(near))) {
    return { kind: "later", span: [start - lead.trimStart().length, end + tail.trimEnd().length] };
  }

  const maybe = inside.match(CONDITION)?.[0] ?? before.match(CONDITION)?.[0] ?? undone.match(CONDITION)?.[0];
  if (maybe) return { kind: "maybe", word: maybe };
  const word = inside.match(NEGATION)?.[0] ?? before.match(NEGATION)?.[0] ?? undone.match(NEGATION)?.[0];
  if (!word) return { kind: "yes" };

  // Widen the quote until the no, and its "for now", are part of the evidence.
  const noBefore = NEGATION.test(before) ? left + before.search(NEGATION) : start;
  const nowBefore = before.search(new RegExp(`\\b${FOR_NOW}\\b`, "i"));
  const from = Math.min(noBefore, nowBefore === -1 ? start : left + nowBefore);
  let to = end + undone.length;
  const grow = (re: RegExp) => {
    to += text.slice(to).match(re)?.[0].length ?? 0;
  };
  grow(/^\s*(?:be\s+)?(?:needed|required|necessary|chahiye|chaiye|karna|rakhna)\b/i);
  grow(new RegExp(`^\\s*${FOR_NOW}\\b`, "i"));
  grow(new RegExp(`^${PUT_OFF.source}`, "i"));

  const noInside = NEGATION.test(inside);
  const gapBefore = noInside || noBefore === start ? "" : t.slice(noBefore, start).replace(REFUSED, "").replace(NEGATION, "");
  const gapAfter = noInside || !undone ? "" : undone.replace(NEGATION, "");
  const clear =
    canExclude &&
    t.slice(to).match(/[.!?\n]/)?.[0] !== "?" && !text.slice(from, to).includes("?") &&
    !EXCEPTION.test(t.slice(from, Math.max(to, right))) &&
    // "No login and contact form": can't tell what the no covers.
    !/\b(?:and|aur)\b/i.test(gapBefore) && !WANTS.test(gapBefore) && !WANTS.test(gapAfter) &&
    gapBefore.split(/\s+/).length <= 8 && gapAfter.split(/\s+/).length <= 5 &&
    statements(text.slice(from, to)).filter((p) => isNegative(p.text)).every((p) => refuses(field, settleWords(p.text), t.slice(left, from)));
  return { kind: "no", word, clear, span: [from, to] };
}

/** Is this point something to leave out? "later": leave it out of this version. Works on the text, so manual edits count too. */
export function leftOut(point: { field: FieldId; text: string; source?: string; reply?: { question: string | null; out: boolean } }): "no" | "later" | null {
  // "Should customers be able to cancel? No" was judged when the reply was read. Reading it again would misjudge the question.
  if (point.reply?.question && point.source !== "user") return point.reply.out ? "no" : null;
  const s = readStance(point.text, point.field, [0, point.text.length]);
  if (s.kind === "later") return "later";
  if (s.kind !== "no" || !s.clear) return null;
  return new RegExp(`\\b${FOR_NOW}\\b`, "i").test(point.text) || point.text.search(PUT_OFF) !== -1 ? "later" : "no";
}

/** "Contact form, no login" → "Contact form". What is still wanted in a point that also rules something out. */
export function wantedPart(text: string): string {
  return statements(text).filter((p) => !isNegative(p.text)).map((p) => p.text).join(", ");
}

/** Ruling out a login doesn't say what the site must do. Ruling out online payments does settle payments. */
export function settlesDecision(point: Parameters<typeof leftOut>[0]): boolean {
  if (point.field !== "pages" && point.field !== "features") return true;
  if (point.reply?.question && point.source !== "user") return !point.reply.out;
  const out = leftOut(point);
  return !out || (out === "no" && wantedPart(point.text) !== "");
}
