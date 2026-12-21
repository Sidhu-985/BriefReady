"use client";

import { useState } from "react";
import { fieldLabel } from "@/lib/briefready/checklist";
import type { ReplyResult } from "@/lib/briefready/reply";
import { MAX_REQUEST_CHARS, type Question, type Review } from "@/lib/briefready/types";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Props = {
  review: Review;
  /** The questions the client saw, in order. */
  sent: Question[];
  last: ReplyResult | null;
  onResult: (result: ReplyResult) => void;
  onUndo: () => void;
};

export function ReplyBox({ review, sent, last, onResult, onUndo }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ review, sent: sent.map((q) => q.id), reply: text }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) throw new Error(body?.error ?? "The server didn't respond. Your text is still here, so try again.");
      const result = body as ReplyResult;
      onResult(result);
      // Keep the text when nothing matched, so the user can try again.
      if (result.settled + result.open + result.added + result.clashes > 0) setText("");
    } catch (e) {
      setError(e instanceof TypeError ? "Couldn't reach the server. Check your connection and try again." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const nothing = last && last.settled + last.open + last.added + last.clashes === 0;
  return (
    <section aria-labelledby="reply-title" className="mt-6 rounded-2xl border border-line p-5">
      <h2 id="reply-title" className="text-xl font-bold">{review.replies?.length ? "Got another reply?" : "Got a reply?"}</h2>
      <p className="text-sm text-dim">Paste it here. Answers move to Confirmed, each with the client&apos;s exact words.</p>
      <label htmlFor="reply" className="sr-only">Client&apos;s reply</label>
      <textarea
        id="reply"
        rows={4}
        value={text}
        maxLength={MAX_REQUEST_CHARS}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste the WhatsApp or email reply"
        className="grow-text mt-4 block min-h-28 w-full rounded-lg border border-line bg-night px-3 py-2 font-theirs text-lg placeholder:text-dim focus:border-lamp focus:outline-none"
      />
      {sent.length > 0 && (
        <details className="mt-3 text-sm text-dim">
          <summary>Matched against {plural(sent.length, "question")}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">{sent.map((q) => <li key={q.id}>{q.text}</li>)}</ol>
        </details>
      )}
      <button type="button" disabled={busy || !text.trim()} onClick={send} className="mt-4 rounded-lg bg-lamp px-4 py-2 font-semibold text-night hover:bg-[#ffc75f] disabled:opacity-50">
        {busy ? "Reading the reply" : "Update the brief"}
      </button>
      {error && <p role="alert" className="mt-4 rounded-lg border border-gap/50 px-4 py-3 text-gap">{error}</p>}
      <div aria-live="polite">
        {last && !busy && (
          <div className="mt-4 rounded-lg bg-panel px-4 py-3">
            {nothing ? (
              <p>
                {last.trace.some((s) => s.kind === "warn" && s.node === "Reply Reader")
                  ? "The AI is busy right now, so only numbered answers (1. … 2. …) can be matched. Nothing changed, and your text is still in the box. Wait a minute and try again, or number the answers."
                  : "No answers found in that reply, so nothing changed."}
              </p>
            ) : (
              <>
                <p className="font-semibold">
                  <span className="text-said">{plural(last.settled, "answer")} settled</span>
                  {last.open > 0 && <>, <span className="text-lamp">{last.open} still unclear</span></>}
                  {last.added > 0 && <>, {plural(last.added, "new point")}</>}
                </p>
                {last.clashes > 0 && <p className="mt-1 text-lamp">The reply changes {plural(last.clashes, "earlier point")}. I&apos;ve added a question to check which is right.</p>}
                <p className="mt-1 text-sm text-dim">Updated: {last.fields.map(fieldLabel).join(", ")}.</p>
              </>
            )}
            <button type="button" onClick={onUndo} className="mt-2 text-sm underline decoration-line underline-offset-4 hover:decoration-lamp">Undo this reply</button>
          </div>
        )}
      </div>
    </section>
  );
}
