import { geminiModel } from "@/lib/briefready/model";
import { applyReply } from "@/lib/briefready/reply";
import { MAX_REQUEST_CHARS, Review } from "@/lib/briefready/types";
import { allow } from "@/lib/rate-limit";
import { z } from "zod";

export const maxDuration = 30;

/** A review with its points, questions and earlier replies. Far more than a real one needs. */
const MAX_BODY_CHARS = 120_000;
const Body = z.object({ review: Review, sent: z.array(z.string()).max(60), reply: z.string() });

const fail = (message: string, status: number) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_CHARS) return fail("This review is too large to update. Start a new one.", 413);
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Handled below, like any other bad body.
  }
  const body = Body.safeParse(json);
  if (!body.success) return fail("This review couldn't be read. Refresh the page and try again.", 400);
  const { review, sent, reply } = body.data;
  if (!reply.trim()) return fail("Paste the client's reply first.", 400);
  if (reply.length > MAX_REQUEST_CHARS) return fail(`This reply is over ${MAX_REQUEST_CHARS.toLocaleString("en-IN")} characters. Paste the part with the answers.`, 413);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!(await allow(ip))) return fail("You've reached the limit of 30 reviews an hour. Try again later.", 429);
  try {
    return Response.json(await applyReply(review, sent, reply, geminiModel()));
  } catch (e) {
    // Log the kind of failure only. The client's words are never logged.
    console.error("reply failed:", e instanceof Error ? e.name : "unknown");
    return fail("The reply couldn't be read. Nothing was changed, so try again.", 500);
  }
}
