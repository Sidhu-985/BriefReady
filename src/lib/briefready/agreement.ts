import { WEBSITE_CHECKLIST, fieldLabel } from "./checklist";
import { buildChecklist } from "./compose";
import { leftOut } from "./stance";
import type { FieldId, Item, Question } from "./types";

/* The scope both sides agree to. Only confirmed points get in, each with the words that prove it. All code, no model. */

export type ScopeLine = { text: string; proof: string };
export type AgreedScope = {
  title: string;
  /** Price and date decisions nobody has settled. Above zero, this is a draft. */
  openEssentials: number;
  groups: { label: string; lines: ScopeLine[] }[];
  excluded: ScopeLine[];
  /** Labels of decisions that are still open. */
  open: string[];
};

const ORDER: FieldId[] = ["purpose", "pages", "features", "payments", "other", "content", "design", "deadline", "budget", "hosting", "maintenance", "done"];

function proofOf(i: Item): string {
  if (i.source === "user" || !i.quote) return "Added by us. Please check this one";
  const where = i.reply ? (i.reply.n === 0 ? "your reply" : `your reply ${i.reply.n + 1}`) : "your first message";
  return `"${i.quote.trim()}", ${where}`;
}

export function buildScope(title: string, items: Item[], questions: Question[]): AgreedScope {
  const confirmed = items.filter((i) => i.status === "confirmed" && i.text.trim());
  const line = (i: Item): ScopeLine => ({ text: i.text.trim(), proof: proofOf(i) });
  const open = new Set<FieldId>([...items.filter((i) => i.status !== "confirmed").map((i) => i.field), ...questions.filter((q) => q.blocking).map((q) => q.field)]);
  return {
    title,
    openEssentials: WEBSITE_CHECKLIST.filter((d) => d.blocking && open.has(d.id)).length,
    groups: ORDER
      .map((f) => ({ label: fieldLabel(f), lines: confirmed.filter((i) => i.field === f && !leftOut(i)).map(line) }))
      .filter((g) => g.lines.length),
    excluded: confirmed.filter(leftOut).map((i) => ({ ...line(i), text: i.text.trim() + (leftOut(i) === "later" ? " (not in this version)" : "") })),
    open: ORDER.filter((f) => open.has(f)).map(fieldLabel),
  };
}

const status = (s: AgreedScope) =>
  s.openEssentials
    ? `Draft. ${s.openEssentials} ${s.openEssentials === 1 ? "decision" : "decisions"} that can change the price or date ${s.openEssentials === 1 ? "is" : "are"} still open.`
    : "Every decision that can change the price or date is settled.";
const CLOSING = "Anything not listed here is outside this price. If this is right, please reply \"Agreed\".";
const DRAFT_CLOSING = "This isn't final until the open points are answered.";

export function scopeToText(s: AgreedScope, items: Item[]): string {
  const block = (label: string, lines: ScopeLine[]) => `${label.toUpperCase()}\n${lines.map((l) => `- ${l.text}\n  (${l.proof})`).join("\n")}`;
  const tasks = buildChecklist(items);
  return [
    s.title, status(s),
    ...s.groups.map((g) => block(g.label, g.lines)),
    tasks.length && `WHAT WILL BE DELIVERED\n${tasks.map((t) => `[ ] ${t}`).join("\n")}`,
    s.excluded.length && block("Not included", s.excluded),
    s.open.length && `STILL OPEN\n${s.open.map((o) => `- ${o}`).join("\n")}`,
    s.openEssentials ? DRAFT_CLOSING : CLOSING,
  ].filter(Boolean).join("\n\n") + "\n";
}

export function scopeToMarkdown(s: AgreedScope, items: Item[]): string {
  const block = (label: string, lines: ScopeLine[]) => `## ${label}\n${lines.map((l) => `- ${l.text}  \n  *${l.proof}*`).join("\n")}`;
  const tasks = buildChecklist(items);
  return [
    `# ${s.title}`, status(s),
    ...s.groups.map((g) => block(g.label, g.lines)),
    tasks.length && `## What will be delivered\n${tasks.map((t) => `- [ ] ${t}`).join("\n")}`,
    s.excluded.length && block("Not included", s.excluded),
    s.open.length && `## Still open\n${s.open.map((o) => `- ${o}`).join("\n")}`,
    s.openEssentials ? DRAFT_CLOSING : CLOSING,
  ].filter(Boolean).join("\n\n") + "\n";
}
