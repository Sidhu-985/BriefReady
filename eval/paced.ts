import type { Model } from "../src/lib/briefready/model";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
export const gaveUp = { count: 0 };

/** Stays under the free tier's 15 calls a minute, and retries when Gemini is busy, so limits don't pollute the score. */
export function paced(inner: Model): Model {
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
            gaveUp.count++;
            throw error;
          }
          if ((error as { status?: number }).status === 429) next = Date.now() + 30_000;
        }
      }
    },
  };
}
