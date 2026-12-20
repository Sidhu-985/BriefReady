"use client";

import { useState, useSyncExternalStore } from "react";
import { findVague } from "@/lib/briefready/rules";
import { MAX_REQUEST_CHARS, MIN_REQUEST_CHARS, type TraceStep } from "@/lib/briefready/types";
import { parseSaved, readSaved, subscribe, writeSaved, type Saved } from "@/lib/saved-review";
import { streamReview } from "@/lib/stream-review";
import { Explain } from "./explain";
import { LitTextarea } from "./lit-textarea";
import { MessageWall } from "./message-wall";
import { TraceLine } from "./trace-line";
import { Workspace } from "./workspace";

const SAMPLES = [
  {
    name: "Bakery",
    text: "Hi, I need a modern website for my bakery, ASAP. Customers should be able to use online ordering. Simple design please. I will send the photos. Maybe a blog later. Budget is low.",
  },
  {
    name: "Clinic",
    text: "We need a 5 page website for our clinic: Home, About, Services, Gallery and Contact. Patients should be able to use an appointment booking form. It must be live before 15 January 2027. Budget is Rs 25,000. We already have the domain. Make it look professional and fast.",
  },
  {
    name: "Shop, in Hinglish",
    text: "Bhai mujhe apni dukaan ke liye website chahiye, online order ka option ho. Jaldi chahiye, Diwali se pehle. Online payment nahi chahiye abhi. Design accha hona chahiye.",
  },
];

const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

const textLink = "underline decoration-line underline-offset-4 hover:decoration-lamp";

export function BriefReady() {
  const [text, setText] = useState(SAMPLES[0].text);
  const [running, setRunning] = useState(false);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [unrelated, setUnrelated] = useState(false);
  const [open, setOpen] = useState<Saved | null>(null);
  const [picked, setPicked] = useState(0);
  const saved = parseSaved(useSyncExternalStore(subscribe, readSaved, () => null));

  const vague = findVague(text);
  const current = vague[Math.min(picked, vague.length - 1)];

  function change(next: string) {
    setText(next);
    setPicked(0);
    setError(null);
    setUnrelated(false);
  }

  async function run(anyway = false) {
    if (text.trim().length < MIN_REQUEST_CHARS) {
      setError("Paste the client's full message first. This is too short to review.");
      return;
    }
    setRunning(true);
    setError(null);
    setUnrelated(false);
    setTrace([]);
    const steps: TraceStep[] = [];
    let finished = false;
    try {
      await streamReview(text, anyway, (e) => {
        if (e.type === "step") {
          steps.push(e.step);
          setTrace([...steps]);
          return;
        }
        finished = true;
        if (e.type === "error") {
          setError(e.message);
          return;
        }
        if (e.review.scope === "unrelated" && !anyway) {
          setUnrelated(true);
          return;
        }
        const next = { review: e.review, trace: steps };
        writeSaved(next);
        setOpen(next);
        window.scrollTo({ top: 0 });
      });
      if (!finished) setError("The connection dropped before the review finished. Your text is still here, so try again.");
    } catch (e) {
      const offline = e instanceof TypeError;
      setError(offline ? "Couldn't reach the server. Check your connection and try again." : (e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  if (open) {
    return (
      <Workspace
        key={open.review.items[0]?.id}
        saved={open}
        onChange={(review, trace, edits) => writeSaved({ review, trace, edits })}
        onBack={() => {
          change(open.review.request);
          setOpen(null);
          setTrace([]);
        }}
      />
    );
  }

  return (
    <>
      <main>
        <section className="relative overflow-hidden">
          <MessageWall />
          <div className="absolute inset-0 bg-linear-to-r from-night via-night/80 to-night/10" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-linear-to-b from-transparent to-night" />

          <div className="relative mx-auto max-w-6xl px-5 pt-6 pb-16 sm:px-8">
            <p className="text-lg font-bold tracking-tight">BriefReady</p>
            <h1 className="mt-7 max-w-3xl text-[clamp(2.4rem,6vw,4.5rem)] leading-none font-extrabold tracking-[-0.035em]">
              Find what the client didn&apos;t say.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-dim">
              Paste a website request. You get a draft brief with the client&apos;s own words as proof, and the questions to send back.
            </p>

            <form
              className="mt-6 max-w-3xl"
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
            >
              <div className="rounded-2xl border border-line bg-panel shadow-[0_24px_80px_-20px_#000] focus-within:border-lamp">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-4 text-sm">
                  <label htmlFor="request" className="mr-auto font-semibold">Client&apos;s message</label>
                  <span className="text-dim">Try a sample:</span>
                  {SAMPLES.map((s) => (
                    <button key={s.name} type="button" onClick={() => change(s.text)} aria-pressed={text === s.text} className={`py-1 ${textLink} aria-pressed:decoration-lamp`}>
                      {s.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!text}
                    onClick={() => {
                      change("");
                      document.getElementById("request")?.focus();
                    }}
                    className={`py-1 ${textLink} disabled:opacity-40`}
                  >
                    Clear
                  </button>
                </div>

                <LitTextarea id="request" value={text} onChange={change} placeholder="Paste the WhatsApp message or email here" />

                {current && (
                  <div className="border-t border-line px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Vague words in this message">
                      <span className="text-sm text-dim">Could mean anything:</span>
                      {vague.map((v, i) => (
                        <button
                          key={v.span[0]}
                          type="button"
                          aria-pressed={v === current}
                          onMouseEnter={() => setPicked(i)}
                          onFocus={() => setPicked(i)}
                          onClick={() => setPicked(i)}
                          className="rounded-md px-2 py-0.5 font-theirs text-lamp hover:bg-lamp/15 aria-pressed:bg-lamp aria-pressed:text-night"
                        >
                          {v.quote}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 min-h-12 text-sm sm:min-h-6" aria-live="polite">
                      {current.why} <span className="text-dim">{current.couldMean.join(" ")}</span>
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 border-t border-line p-4">
                  <button type="submit" disabled={running || !text.trim()} className="rounded-xl bg-lamp px-6 py-3 text-lg font-bold text-night hover:bg-[#ffc75f] disabled:opacity-50">
                    {running ? "Reviewing" : "Review this request"}
                  </button>
                  <span className="text-sm text-dim">
                    {text.length > MAX_REQUEST_CHARS * 0.9
                      ? `${text.length} of ${MAX_REQUEST_CHARS} characters`
                      : "No sign-up. Phone numbers and emails are hidden from the AI."}
                  </span>
                </div>
              </div>

              {error && <p role="alert" className="mt-4 rounded-lg border border-gap/50 bg-night px-4 py-3 text-gap">{error}</p>}
              {unrelated && (
                <div ref={reveal} role="alert" className="mt-4 rounded-lg border border-lamp/40 bg-night px-5 py-4">
                  <p className="text-lg font-semibold">This doesn&apos;t look like a website project.</p>
                  <p className="mt-1 max-w-xl text-dim">
                    BriefReady works best with client messages about building or improving websites. Try pasting a website-related request.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        // Keep the message: selected, so pasting replaces it and clicking edits it.
                        setUnrelated(false);
                        (document.getElementById("request") as HTMLTextAreaElement | null)?.select();
                      }}
                      className="rounded-lg bg-lamp px-4 py-2 font-bold text-night hover:bg-[#ffc75f]"
                    >
                      Try another message
                    </button>
                    <button type="button" onClick={() => run(true)} className={`py-2 ${textLink}`}>Generate anyway</button>
                  </div>
                </div>
              )}
              {running && (
                <ol className="mt-4 space-y-1 rounded-lg border border-line bg-night px-4 py-3" aria-live="polite">
                  {trace.length === 0 && <li className="text-dim">Starting the review</li>}
                  {trace.map((s, i) => <TraceLine key={i} step={s} />)}
                </ol>
              )}
              {!running && saved && (
                <p className="mt-4 flex gap-5">
                  <button type="button" onClick={() => setOpen(saved)} className={textLink}>Reopen your last review</button>
                  <button type="button" onClick={() => writeSaved(null)} className={`text-dim ${textLink}`}>Delete it</button>
                </p>
              )}
            </form>
          </div>
        </section>
        <Explain />
      </main>

      <footer className="mx-auto max-w-6xl px-5 pb-12 text-sm text-dim sm:px-8">
        <p className="max-w-2xl border-t border-line pt-6">
          Requests aren&apos;t stored on our server. Your last review stays in this browser until you delete it.
          When the AI step is on, the message goes to Google&apos;s Gemini API with phone numbers and emails hidden.
          Built by Sidharth Sunil for CodeWarriors India 2026, with help from AI coding tools.
        </p>
      </footer>
    </>
  );
}
