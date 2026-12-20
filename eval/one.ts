/** npx tsx eval/one.ts "message"  shows every step of one agent review. */
import { reviewRequest } from "../src/lib/briefready/graph";
import { geminiModel } from "../src/lib/briefready/model";

async function main() {
  process.loadEnvFile(".env.local");
  const inner = geminiModel();
  if (!inner) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model: typeof inner = {
    async json(args) {
      const t = Date.now();
      try {
        const out = await inner.json(args);
        console.log(`model ok ${Date.now() - t} ms`);
        return out;
      } catch (e) {
        console.log(`model failed ${Date.now() - t} ms: ${String(e).slice(0, 500)}`);
        throw e;
      }
    },
  };
  const r = await reviewRequest(process.argv[2], model);
  console.log(r.mode, r.scope, r.update ? "changes to an existing site" : "");
  for (const i of r.items) console.log(`${i.status.padEnd(9)} ${i.field.padEnd(10)} ${i.text} | ${i.quote ?? ""}`);
  for (const q of r.questions) console.log(`? ${q.text}`);
}
main();
