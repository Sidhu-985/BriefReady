import type { ReviewEvent } from "./briefready/types";

/** Posts the request and reads the server-sent events as each agent step finishes. */
export async function streamReview(text: string, anyway: boolean, onEvent: (e: ReviewEvent) => void) {
  const res = await fetch("/api/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, anyway }),
  });
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? "The review service didn't respond. Your text is still here, so try again.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const p of parts) if (p.startsWith("data: ")) onEvent(JSON.parse(p.slice(6)) as ReviewEvent);
  }
}
