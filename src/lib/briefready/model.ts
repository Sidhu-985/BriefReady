import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/** The only thing the agent graph knows about a model. Swap providers here. */
export type Model = {
  json<T>(args: { system: string; prompt: string; schema: z.ZodType<T> }): Promise<T>;
};

const TIMEOUT_MS = 8_000;
/** Pinned, so behaviour can't change under us. The second is used when the first is busy or slow. */
const MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];

/** Gemini rejects schemas with array length limits ("too many states"). Zod still enforces them on the reply. */
export function geminiSchema(schema: z.ZodType): unknown {
  return JSON.parse(JSON.stringify(z.toJSONSchema(schema), (key, value) => (key === "maxItems" || key === "default" ? undefined : value)));
}

export function geminiModel(): Model | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const ai = new GoogleGenAI({ apiKey });
  const names = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : MODELS;
  return {
    async json({ system, prompt, schema }) {
      let last: unknown;
      for (const model of names) {
        try {
          const res = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction: system,
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: geminiSchema(schema),
              abortSignal: AbortSignal.timeout(TIMEOUT_MS),
            },
          });
          // Zod rejects malformed output before it reaches the verifier or the screen.
          return schema.parse(JSON.parse(res.text ?? ""));
        } catch (error) {
          last = error;
          // Name and status only: error text could repeat the client's words.
          const { name, status } = error as { name?: string; status?: number };
          console.warn(`${model} failed: ${name ?? "error"} ${status ?? ""}`.trim());
        }
      }
      throw last;
    },
  };
}
