/** npm run eval          rules only, no key needed
 *  npm run eval -- --ai  full agent graph, needs GEMINI_API_KEY in .env.local */
import { writeFileSync } from "node:fs";
import { reviewRequest } from "../src/lib/briefready/graph";
import { geminiModel, type Model } from "../src/lib/briefready/model";
import { REQUESTS } from "./requests";
import { score, total } from "./score";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
let gaveUp = 0;

/** Stays under the free tier's 15 calls a minute, and retries when Gemini is busy, so limits don't pollute the score. */
function paced(inner: Model): Model {
  let next = 0;
  return {
    async json(args) {
      for (let attempt = 1; ; attempt++) {
        await sleep(Math.max(0, next - Date.now()));
        next = Date.now() + 4_300;
        try {
          return await inner.json(args);
        } catch (error) {
          if (attempt === 4) {
            gaveUp++;
            throw error;
          }
          if ((error as { status?: number }).status === 429) next = Date.now() + 30_000;
        }
      }
    },
  };
}

async function main() {
  const useAi = process.argv.includes("--ai");
  if (useAi) process.loadEnvFile(".env.local");
  const gemini = useAi ? geminiModel() : null;
  const model = gemini && paced(gemini);
  if (useAi && !model) throw new Error("GEMINI_API_KEY is not set in .env.local");

  const scores = [];
  const reviews = [];
  let fellBack = 0;
  for (const r of REQUESTS) {
    const review = await reviewRequest(r.text, model);
    if (useAi && review.mode === "rules") fellBack++;
    reviews.push({ id: r.id, ...review });
    scores.push(score(r, review));
  }
  if (useAi) writeFileSync(`eval/last-${process.env.GEMINI_MODEL || "default"}.json`, JSON.stringify(reviews, null, 1));
  const t = total(scores);
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  console.log(`Mode: ${useAi ? "agent" : "rules only"}, ${REQUESTS.length} requests${fellBack ? `, ${fellBack} fell back to rules` : ""}`);
  if (gaveUp) console.log(`NOT A CLEAN RUN: ${gaveUp} model calls failed after 4 tries`);
  console.log(`Confirmed items:        ${t.confirmed}`);
  console.log(`Unsupported confirmed:  ${t.unsupported.length} (target 0)`);
  console.log(`False downgrades:       ${pct(t.falseDowngradeRate)} (target 10% or less)`);
  console.log(`Missing recall:         ${pct(t.missingRecall)} (target 80% or more)`);
  console.log(`Blocking gaps asked:    ${pct(t.blockingCoverage)} (target 100%)`);
  if (t.unsupported.length) console.log("\nUnsupported:\n  " + t.unsupported.join("\n  "));
  if (t.downgraded.length) console.log("\nSettled but not confirmed:\n  " + t.downgraded.join("\n  "));
  if (t.notFlagged.length) console.log("\nMissing but not flagged:\n  " + t.notFlagged.join("\n  "));
  if (t.unsupported.length) process.exitCode = 1;
}
main();
