import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/** The only thing the agent graph knows about a model. Swap providers here. */
export type Model = {
  json<T>(args: { system: string; prompt: string; schema: z.ZodType<T> }): Promise<T>;
};

const TIMEOUT_MS = 18_000;

export function geminiModel(): Model | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  return {
    async json({ system, prompt, schema }) {
      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: system,
          temperature: 0,
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(schema),
          abortSignal: AbortSignal.timeout(TIMEOUT_MS),
        },
      });
      // Zod rejects malformed output before it reaches the verifier or the screen.
      return schema.parse(JSON.parse(res.text ?? ""));
    },
  };
}
