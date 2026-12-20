/** npx tsx eval/rewordings.ts <review file>  replays saved AI questions through the rewording check. */
import { readFileSync } from "node:fs";
import { planQuestions } from "../src/lib/briefready/compose";
import { isSafeRewording } from "../src/lib/briefready/rewording";
import type { Review } from "../src/lib/briefready/types";

let kept = 0;
let same = 0;
for (const r of JSON.parse(readFileSync(process.argv[2], "utf8")) as (Review & { id: string })[]) {
  for (const original of planQuestions(r.items, r.update)) {
    const text = r.questions.find((q) => q.field === original.field)?.text;
    if (!text) continue;
    if (text === original.text) same++;
    else if (isSafeRewording(text, original.text, r.request)) kept++;
    else console.log(`rejected  ${r.id} ${original.field}\n  original: ${original.text}\n  reworded: ${text}`);
  }
}
console.log(`${kept} rewordings pass, ${same} use the original wording`);
