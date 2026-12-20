import { reviewRequest } from "@/lib/briefready/graph";
import { geminiModel } from "@/lib/briefready/model";
import { MAX_REQUEST_CHARS, MIN_REQUEST_CHARS, type ReviewEvent } from "@/lib/briefready/types";
import { allow } from "@/lib/rate-limit";
import { z } from "zod";

export const maxDuration = 60;

const Body = z.object({ text: z.string(), anyway: z.boolean().default(false) });

const fail = (message: string, status: number) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Send the request as text.", 400);
  const text = parsed.data.text;
  if (text.trim().length < MIN_REQUEST_CHARS) return fail("Paste the client's full message first. This is too short to review.", 400);
  if (text.length > MAX_REQUEST_CHARS) return fail(`This message is over ${MAX_REQUEST_CHARS.toLocaleString("en-IN")} characters. Paste the part that describes the project.`, 413);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!(await allow(ip))) return fail("You've reached the limit of 30 reviews an hour. Try again later.", 429);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ReviewEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // The browser closed the page. Nothing left to tell it.
        }
      };
      try {
        const review = await reviewRequest(text, geminiModel(), (step) => send({ type: "step", step }), parsed.data.anyway);
        send({ type: "result", review });
      } catch (e) {
        // Log the kind of failure only. The request text is never logged.
        console.error("review failed:", e instanceof Error ? e.name : "unknown");
        send({ type: "error", message: "The review didn't finish. Your text is still here, so try again." });
      }
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}
