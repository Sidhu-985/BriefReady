/** Scores BriefReady's saved live answers and ChatGPT's pasted answers with the same code and labels. Makes no AI calls. Rules: eval/chatgpt/RULES.md */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { WEBSITE_CHECKLIST, decision } from "../src/lib/briefready/checklist";
import { Review, type Item, type Question } from "../src/lib/briefready/types";
import { REQUESTS } from "./requests";
import { score, type Score } from "./score";

const read = (name: string) => readFileSync(fileURLToPath(new URL(`./chatgpt/${name}`, import.meta.url)), "utf8");
const fieldOf = (label: string) => {
  const found = WEBSITE_CHECKLIST.find((d) => d.label === label.trim());
  if (!found) throw new Error(`Unknown decision: ${label}`);
  return found.id;
};

function parseChatGPT(id: string, request: string): Review {
  const part = read("answers.md").split(`\n## ${id}\n`)[1].split("\n## ")[0];
  const items = [...part.matchAll(/^\| (Confirmed|Unclear|Missing) \| ([^|]+) \|([^|]*)\|$/gm)].map((m, n): Item => {
    const quote = m[3].trim().replace(/^"|"$/g, "") || null;
    const at = quote ? request.indexOf(quote) : -1;
    return {
      id: `${n}`, field: fieldOf(m[2]), text: quote ?? m[2], status: m[1].toLowerCase() as Item["status"], quote,
      span: quote && at >= 0 ? [at, at + quote.length] : null, doubt: null, why: null, source: "model",
    };
  });
  const questions = [...part.matchAll(/^\d+\. (.+) \[([^\]]+)\]$/gm)].map((m, n): Question => {
    const field = fieldOf(m[2]);
    return { id: `c${n}`, field, text: m[1], blocking: !!decision(field)?.blocking, send: true };
  });
  return Review.parse({ request, mode: "agent", notice: null, items, questions });
}

const saved = JSON.parse(read("briefready.json")).results as { id: string; review: unknown }[];
const totals = { BriefReady: [] as Score[], ChatGPT: [] as Score[] };
const sent = { BriefReady: 0, ChatGPT: 0 };
const listed = { BriefReady: 0, ChatGPT: 0 };
for (const { id, review } of saved) {
  const label = REQUESTS.find((r) => r.id === id)!;
  for (const [who, r] of [["BriefReady", Review.parse(review)], ["ChatGPT", parseChatGPT(id, label.text)]] as const) {
    totals[who].push(score(label, r));
    listed[who] += r.questions.length;
    sent[who] += r.questions.filter((q) => q.send).length;
  }
}
for (const who of ["BriefReady", "ChatGPT"] as const) {
  const all = totals[who];
  const sum = (f: (s: Score) => number) => all.reduce((n, s) => n + f(s), 0);
  const unsupported = all.flatMap((s) => s.unsupported);
  const pointless = all.flatMap((s) => s.pointless);
  console.log(`\n${who}, ${all.length} messages`);
  console.log(`  Wrongly Confirmed:              ${unsupported.length} of ${sum((s) => s.confirmed)} ${unsupported.join("; ")}`);
  console.log(`  Clear decisions Confirmed:      ${sum((s) => s.settled - s.downgraded.length)} of ${sum((s) => s.settled)} ${all.flatMap((s) => s.downgraded).join("; ")}`);
  console.log(`  Missing decisions flagged:      ${sum((s) => s.foundMissing)} of ${sum((s) => s.expectedMissing)} ${all.flatMap((s) => s.notFlagged).join("; ")}`);
  console.log(`  Open price/date decisions asked: ${sum((s) => s.blockingAsked)} of ${sum((s) => s.blockingOpen)}`);
  console.log(`  Pointless questions:            ${pointless.length} ${pointless.join("; ")}`);
  console.log(`  Questions:                      ${listed[who]} listed, ${sent[who]} in the message by default`);
}
