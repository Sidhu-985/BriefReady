/** Scores the client-reply loop on made-up pairs. `--held-out` uses the second set. `--rules` runs without AI. `--only id` runs one pair. */
import { writeFileSync } from "node:fs";
import { decision } from "../src/lib/briefready/checklist";
import { reviewRequest } from "../src/lib/briefready/graph";
import { geminiModel } from "../src/lib/briefready/model";
import { applyReply } from "../src/lib/briefready/reply";
import type { Question } from "../src/lib/briefready/types";
import { locateAll } from "../src/lib/briefready/verifier";
import { gaveUp, paced } from "./paced";
import { HELD_OUT, PAIRS } from "./replies";

async function main() {
  const rulesOnly = process.argv.includes("--rules");
  const only = process.argv[process.argv.indexOf("--only") + 1];
  const inner = rulesOnly ? null : geminiModel();
  if (!rulesOnly && !inner) throw new Error("Set GEMINI_API_KEY, or use --rules");
  const model = inner && paced(inner);

  let expected = 0, settled = 0, confirmed = 0, changes = 0, caught = 0, shouldStayOpen = 0, stayedOpen = 0;
  const wrong: string[] = [], missed: string[] = [], record: unknown[] = [];
  const pairs = process.argv.includes("--held-out") ? HELD_OUT : PAIRS;
  for (const p of pairs.filter((x) => !process.argv.includes("--only") || x.id === only)) {
    // The first review uses rules only, so every run starts from the same points.
    const first = await reviewRequest(p.request, null);
    const asked: Question[] = [
      ...p.ask.map((f) => first.questions.find((q) => q.id === `q-${f}`) ?? { id: `q-${f}`, field: f, text: decision(f)!.question, blocking: true, send: true }),
      ...(p.about ?? []).map((text, i): Question => ({ id: `about-${i}`, field: "features", text, blocking: false, send: true })),
    ];
    // Project questions here hang on no point, so give them one that stays.
    const anchor = first.items.find((i) => i.field === "features" && i.status === "confirmed") ?? first.items[0];
    const ids = new Map(asked.map((q) => [q.id, q.id.startsWith("about-") ? `about-${anchor.id}-${q.id.slice(6)}` : q.id]));
    const questions = [...asked.map((q) => ({ ...q, id: ids.get(q.id)! })), ...first.questions.filter((q) => !asked.some((a) => a.id === q.id))];
    const { review, trace } = await applyReply({ ...first, questions }, [...ids.values()], p.reply, model);
    const mine = review.items.filter((i) => i.reply);
    const firm = mine.filter((i) => i.status === "confirmed");

    for (const i of firm) {
      confirmed++;
      const exact = !!i.span && p.reply.slice(...i.span) === i.quote;
      const banned = (p.never ?? []).some((n) => locateAll(p.reply, n).some(([a, b]) => i.span![0] < b && a < i.span![1]));
      if (!exact || banned) wrong.push(`${p.id}: ${i.field} "${i.quote}"`);
    }
    const isFirm = (id: string) => {
      const q = asked.find((x) => x.id === id)!;
      return firm.some((i) => i.reply!.question === q.text);
    };
    for (const id of p.settled) {
      expected++;
      if (isFirm(id)) settled++;
      else missed.push(`${p.id}: ${id}`);
    }
    for (const id of ids.keys()) {
      if (p.settled.includes(id)) continue;
      shouldStayOpen++;
      if (!isFirm(id) && review.questions.some((q) => q.id === ids.get(id))) stayedOpen++;
      else wrong.push(`${p.id}: ${id} should still be open`);
    }
    for (const f of p.changed ?? []) {
      changes++;
      if (review.items.some((i) => !i.reply && i.field === f && i.doubt === "mixed")) caught++;
      else missed.push(`${p.id}: change to ${f}`);
    }
    record.push({ id: p.id, reply: p.reply, items: mine.map((i) => ({ field: i.field, status: i.status, text: i.text, quote: i.quote, why: i.why })), questions: review.questions.filter((q) => q.send).map((q) => q.text), trace });
    console.log(`${p.id}: ${firm.length} confirmed, ${mine.length - firm.length} unclear`);
  }
  const pct = (a: number, b: number) => `${a} of ${b} (${((100 * a) / b).toFixed(1)}%)`;
  console.log(`\n${pairs.length} pairs, ${rulesOnly ? "rules only" : "with AI"}${gaveUp.count ? `, ${gaveUp.count} AI calls failed` : ""}`);
  console.log(`  Answers settled:          ${pct(settled, expected)}   target 80% or more`);
  console.log(`  Wrongly confirmed:        ${wrong.length} of ${confirmed}   target 0`);
  console.log(`  Open questions kept open: ${pct(stayedOpen, shouldStayOpen)}`);
  console.log(`  Changes of mind caught:   ${pct(caught, changes)}`);
  if (wrong.length) console.log("\nWrong:\n  " + wrong.join("\n  "));
  if (missed.length) console.log("\nMissed:\n  " + missed.join("\n  "));
  writeFileSync(`eval/last-reply${pairs === HELD_OUT ? "-held-out" : ""}.json`, JSON.stringify(record, null, 2));
}

main();
