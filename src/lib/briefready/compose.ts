import { MONEY_PATTERN, OTHER_LABEL, WEBSITE_CHECKLIST, checklistFor, decision, fieldLabel } from "./checklist";
import { findVague } from "./rules";
import { NEGATION, leftOut, settlesDecision, wantedPart } from "./stance";
import type { FieldId, Item, Question } from "./types";

export const TBC = "To be confirmed";
/** With nothing essential left to ask, the message starts with a few optional questions instead of none. */
const STARTS_WITH = 5;

/* Everything here is a template. No model writes the brief, so nothing new can appear in it. */

const list = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
const quoted = (items: Item[]) => list([...new Set(items.map((i) => i.quote).filter(Boolean))].map((q) => `"${q!.replace(/[.,;!]+$/, "")}"`));

/** "I will send the photos" would read as the freelancer's promise, so keep it in the client's voice. */
const asFact = (i: Item) => (/^(?:i|i'll|we|we'll|my|our)\b/i.test(i.text.trim()) ? `Client: "${i.text.trim()}"` : i.text.trim());

/** Ruled-out points say so in plain English, whatever language the client used. */
function asLine(i: Item): string {
  const out = leftOut(i);
  if (i.reply?.question && i.source !== "user") return i.text.trim();
  const note = out === "later" ? " (not in this version)" : out === "no" && !wantedPart(i.text) ? " (not part of the work)" : "";
  return asFact(i) + note + (i.source === "user" ? " (added by us)" : "");
}

export type BriefSection = { field: FieldId; label: string; text: string; settled: boolean };

export function buildBrief(items: Item[], update = false): BriefSection[] {
  const needed = checklistFor(update).map((d) => d.id);
  // A change to an old site shows only what it needs, plus anything the client brought up.
  const fields: FieldId[] = WEBSITE_CHECKLIST.map((d) => d.id).filter((f) => needed.includes(f) || items.some((i) => i.field === f));
  if (items.some((i) => i.field === "other" && i.status === "confirmed")) fields.push("other");
  return fields.map((field) => {
    const mine = items.filter((i) => i.field === field);
    const confirmed = mine.filter((i) => i.status === "confirmed" && i.text.trim());
    if (confirmed.length > 0) {
      // "No blog" is a fact about the pages, but the pages are still open.
      const settled = confirmed.some(settlesDecision);
      const text = [...confirmed.map(asLine), ...(settled ? [] : [`Everything else: ${TBC.toLowerCase()}`])].join("\n");
      return { field, label: fieldLabel(field), text, settled };
    }
    const open = mine.filter((i) => i.status === "unclear" && i.quote);
    const said = quoted(open.filter((i) => i.doubt !== "no"));
    const ruledOut = quoted(open.filter((i) => i.doubt === "no"));
    const notes = [said && `the request says ${said}`, ruledOut && `the client seems to rule out ${ruledOut}`].filter(Boolean);
    const text = notes.length > 0 ? `${TBC} (${notes.join("; ")})` : TBC;
    return { field, label: fieldLabel(field), text, settled: false };
  });
}

/** "Yes, UPI and card" needs its heading to make sense in a list of tasks. */
function answerAsTask(i: Item): string {
  const text = i.text.trim();
  if (text.startsWith(i.reply!.question!) || i.field === "features" || i.field === "other") return text;
  return `${fieldLabel(i.field)}: ${text.replace(/^(?:yes|yeah|yep|ok(?:ay)?)[\s,.!-]+/i, "")}`;
}

/** Deliverables: confirmed things that can be handed over and ticked off. Never something the client ruled out or put off. */
export function buildChecklist(items: Item[]): string[] {
  const deliverable: FieldId[] = ["pages", "features", "payments", "other"];
  const seen = new Set<string>();
  return items
    .filter((i) => i.status === "confirmed" && deliverable.includes(i.field) && i.text.trim())
    .map((i) => {
      const out = leftOut(i);
      if (i.reply?.question && i.source !== "user") return out ? "" : answerAsTask(i);
      if (!out) return i.text.trim();
      return out === "later" || i.field === "payments" ? "" : wantedPart(i.text);
    })
    .filter((t) => {
      if (!t) return false;
      const key = t.toLowerCase();
      return seen.has(key) ? false : (seen.add(key), true);
    });
}

function templateQuestion(field: FieldId, unclear: Item[], settled: boolean, update: boolean): string {
  const d = checklistFor(update).find((x) => x.id === field) ?? decision(field);
  const base = d?.question ?? "Can you tell me more about this?";
  const no = unclear.filter((i) => i.doubt === "no");
  const rest = unclear.filter((i) => i.doubt !== "no" && i.quote);
  // "Nice photos" is about taste, but the open question under Content is who supplies them.
  const vague = rest.flatMap((i) => findVague(i.quote!)).filter((v) => v.field === field);

  const mixed = rest.filter((i) => i.doubt === "mixed");
  if (mixed.length > 0) return `You wrote ${quoted(mixed)}. ${new Set(mixed.map((i) => i.quote)).size > 1 ? "Which one is right?" : "Is it needed or not?"}`;
  if (rest.length > 0) {
    const said = `You wrote ${quoted(rest)}.`;
    const asks = [...new Set(vague.map((v) => v.ask))];
    if (asks.length === 1) return `${said} ${asks[0]}`;
    if (asks.length > 1) return `${said} ${base}`;
    const amount = rest.some((i) => i.quote!.search(MONEY_PATTERN) !== -1 || /\d\s*k\b/i.test(i.quote!));
    if (field === "budget" && amount) return `${said} Is that the most you can spend, or is there some room?`;
    if (!["pages", "features", "payments", "other"].includes(field)) return `${said} ${base}`;
    // Only a client who said "maybe" needs a yes or no. "Around 4 pages" needs detail.
    if (rest.every((i) => !i.doubt)) {
      return field === "features" || field === "other" ? `${said} Can you tell me more about how this should work?` : `${said} ${base}`;
    }
    const now = `${said} Should this be part of the project now, yes or no?`;
    return settled || field === "payments" ? now : `${now} ${base}`;
  }
  if (no.length > 0) {
    const check = no.every((i) => NEGATION.test(i.quote ?? ""))
      ? `You wrote ${quoted(no)}, so I would leave that out. Is that right?`
      : `I understand you don't need ${quoted(no)}. Is that right?`;
    return settled || field === "payments" ? check : `${check} ${base}`;
  }
  return base;
}

/** After the ones that change price or date, ask what costs money before what is paperwork. */
const THEN: FieldId[] = ["content", "hosting", "purpose", "done", "design", "maintenance", "other"];

/** Essential questions start ticked, so the message stays short. The freelancer picks the rest. */
export function tickDefaults(questions: Question[]): Question[] {
  const essential = questions.some((q) => q.blocking);
  return questions.map((q, n) => ({ ...q, send: essential ? q.blocking : n < STARTS_WITH }));
}

/** One question for every open decision, so no gap is shown without a way to ask about it. Blocking ones first. */
export function planQuestions(items: Item[], update = false): Question[] {
  const order: FieldId[] = [...WEBSITE_CHECKLIST.filter((d) => d.blocking).map((d) => d.id), ...THEN];
  return order
    .map((field, rank) => {
      const mine = items.filter((i) => i.field === field);
      const unclear = mine.filter((i) => i.status === "unclear");
      const missing = mine.some((i) => i.status === "missing");
      if (unclear.length === 0 && !missing) return null;
      const blocking = !!decision(field)?.blocking;
      const settled = mine.some((i) => i.status === "confirmed" && settlesDecision(i));
      const weight = (blocking ? 0 : 200) + (settled ? 50 : 0) + rank - (unclear.length > 0 ? 1.5 : 0);
      return { weight, q: { id: `q-${field}`, field, text: templateQuestion(field, unclear, settled, update), blocking, send: blocking } };
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.weight - b.weight)
    .map((x) => x.q);
}

/* ---------- Copy formats ---------- */

export type BriefDoc = { title: string; sections: BriefSection[]; checklist: string[]; questions: Question[] };

export function briefToMarkdown(doc: BriefDoc): string {
  const body = doc.sections.map((s) => `## ${s.label}\n${s.text.split("\n").map((l) => `- ${l}`).join("\n")}`);
  const tasks = doc.checklist.length ? doc.checklist.map((t) => `- [ ] ${t}`).join("\n") : `- ${TBC}`;
  const open = doc.questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
  return [`# ${doc.title}`, ...body, `## Deliverables checklist\n${tasks}`, open && `## Questions for the client\n${open}`]
    .filter(Boolean).join("\n\n") + "\n";
}

export function briefToText(doc: BriefDoc): string {
  const body = doc.sections.map((s) => `${s.label.toUpperCase()}\n${s.text}`);
  const tasks = doc.checklist.length ? doc.checklist.map((t) => `[ ] ${t}`).join("\n") : TBC;
  return [doc.title, ...body, `DELIVERABLES CHECKLIST\n${tasks}`].join("\n\n") + "\n";
}

export function questionsToMessage(questions: Question[], followUp = false): string {
  const lines = questions.filter((q) => q.text.trim()).map((q, i) => `${i + 1}. ${q.text.trim()}`);
  if (followUp) return `Thanks, that helps! ${lines.length === 1 ? "One thing is" : "A few things are"} still open:\n\n${lines.join("\n")}\n\nShort answers are fine. Thank you!`;
  return `Hi! Thanks for the details. Before I start, I need a few answers so I can give you the right price and date:\n\n${lines.join("\n")}\n\nShort answers are fine. Thank you!`;
}

export { OTHER_LABEL };
