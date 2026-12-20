import { WEBSITE_CHECKLIST, decision } from "../src/lib/briefready/checklist";
import { locateAll } from "../src/lib/briefready/verifier";
import { leftOut } from "../src/lib/briefready/stance";
import type { Review } from "../src/lib/briefready/types";
import type { Labelled } from "./requests";

export type Score = {
  confirmed: number;
  /** Confirmed items whose quote isn't in the request, or touches a phrase labelled "never". Must be 0. */
  unsupported: string[];
  settled: number; downgraded: string[];
  expectedMissing: number; foundMissing: number; notFlagged: string[];
  blockingOpen: number; blockingAsked: number;
  /** Questions the client shouldn't get, such as "which pages?" for a small fix. */
  pointless: string[];
  /** Things the client ruled out, and how many the brief keeps as a Confirmed "leave this out". */
  ruledOut: number; keptOut: number; lostNo: string[];
  /** Questions about this project, beyond the checklist. */
  specific: number;
};

export function score(label: Labelled, review: Review): Score {
  const s: Score = { confirmed: 0, unsupported: [], settled: 0, downgraded: [], expectedMissing: 0, foundMissing: 0, notFlagged: [], blockingOpen: 0, blockingAsked: 0, pointless: [], ruledOut: 0, keptOut: 0, lostNo: [], specific: 0 };
  const find = (n: string) => {
    const at = locateAll(label.text, n);
    if (!at.length) throw new Error(`${label.id}: "${n}" is not in the request`);
    return at;
  };
  const banned = label.never.flatMap(find);
  const excluded = (label.excluded ?? []).flatMap(find);
  const within = (span: readonly number[] | null, spans: readonly (readonly number[])[]) => !!span && spans.some(([a, b]) => span[0] < b && a < span[1]);
  for (const i of review.items.filter((x) => x.status === "confirmed")) {
    s.confirmed++;
    const exact = i.span && i.quote && label.text.slice(...i.span) === i.quote;
    const touches = within(i.span, banned) || (within(i.span, excluded) && !leftOut(i));
    // A quote that cuts a number in half is a wrong fact, even though the characters match.
    const cut = i.span && (/\d[.,-]?$/.test(label.text.slice(0, i.span[0])) && /^\d/.test(i.quote ?? "") ||
      /^[.,-]?\d/.test(label.text.slice(i.span[1])) && /\d$/.test(i.quote ?? ""));
    if (!exact || touches || cut) s.unsupported.push(`${label.id}: ${i.field} "${i.text}"`);
  }
  for (const f of label.confirmed) {
    s.settled++;
    if (!review.items.some((i) => i.field === f && i.status === "confirmed")) s.downgraded.push(`${label.id}: ${f}`);
  }
  for (const e of label.excluded ?? []) {
    s.ruledOut++;
    if (review.items.some((i) => i.status === "confirmed" && leftOut(i) && within(i.span, find(e)))) s.keptOut++;
    else s.lostNo.push(`${label.id}: ${e}`);
  }
  s.specific = review.questions.filter((q) => q.id.startsWith("about-")).length;
  for (const f of label.missing) {
    s.expectedMissing++;
    if (review.items.some((i) => i.field === f && i.status === "missing")) s.foundMissing++;
    else s.notFlagged.push(`${label.id}: ${f}`);
  }
  for (const d of WEBSITE_CHECKLIST.filter((x) => x.blocking)) {
    const mine = review.items.filter((i) => i.field === d.id);
    if (!mine.some((i) => i.status !== "confirmed")) continue;
    s.blockingOpen++;
    if (review.questions.some((q) => q.field === d.id && decision(q.field)?.blocking)) s.blockingAsked++;
  }
  s.pointless = (label.notAsked ?? []).filter((f) => review.questions.some((q) => q.field === f)).map((f) => `${label.id}: ${f}`);
  return s;
}

export function total(scores: Score[]) {
  const sum = (f: (s: Score) => number) => scores.reduce((n, s) => n + f(s), 0);
  return {
    confirmed: sum((s) => s.confirmed),
    unsupported: scores.flatMap((s) => s.unsupported),
    downgraded: scores.flatMap((s) => s.downgraded),
    falseDowngradeRate: sum((s) => s.downgraded.length) / sum((s) => s.settled),
    missingRecall: sum((s) => s.foundMissing) / sum((s) => s.expectedMissing),
    pointless: scores.flatMap((s) => s.pointless),
    ruledOut: sum((s) => s.ruledOut), keptOut: sum((s) => s.keptOut), lostNo: scores.flatMap((s) => s.lostNo),
    specific: sum((s) => s.specific), withSpecific: scores.filter((s) => s.specific > 0).length,
    notFlagged: scores.flatMap((s) => s.notFlagged),
    blockingCoverage: sum((s) => s.blockingAsked) / Math.max(1, sum((s) => s.blockingOpen)),
  };
}
