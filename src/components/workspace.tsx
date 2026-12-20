"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { buildScope, scopeToMarkdown, scopeToText } from "@/lib/briefready/agreement";
import { fieldLabel } from "@/lib/briefready/checklist";
import { TBC, briefToMarkdown, briefToText, buildBrief, buildChecklist, planQuestions, questionsToMessage } from "@/lib/briefready/compose";
import type { ReplyResult } from "@/lib/briefready/reply";
import { stillFits } from "@/lib/briefready/specific";
import type { Item, Question, Review, Status, TraceStep } from "@/lib/briefready/types";
import type { Edits, Saved } from "@/lib/saved-review";
import { CopyButton } from "./copy-button";
import { Highlighted } from "./highlighted";
import { ItemRow, RemoveButton, STATUS_ORDER, inputStyle } from "./item-row";
import { ReplyBox } from "./reply-box";
import { STATUS } from "./status";
import { TraceLine } from "./trace-line";

const TABS = ["points", "brief", "questions"] as const;
type Tab = (typeof TABS)[number];
const QUESTION_GROUPS = [
  { id: "ask-first", blocking: true, title: "Ask before you quote", help: "The answers can change the price or the date." },
  { id: "ask-optional", blocking: false, title: "Optional", help: "Good to settle too. Tick the ones you want to send." },
];
const smallButton = "rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-raised";
const newId = () => crypto.randomUUID().slice(0, 8);
const focusSoon = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);

type Props = { saved: Saved; onChange: (review: Review, trace: TraceStep[], edits: Edits) => void; onBack: () => void };

export function Workspace({ saved, onChange, onBack }: Props) {
  // The request, replies and scan settings. Points and questions are edited below.
  const [review, setReview] = useState(saved.review);
  const [items, setItems] = useState(review.items);
  const [allQuestions, setQuestions] = useState(review.questions);
  // A question about a point you removed or ruled out is hidden, and returns if you undo that.
  const questions = useMemo(() => allQuestions.filter((q) => stillFits(q, items)), [allQuestions, items]);
  const sending = questions.filter((q) => q.send && q.text.trim());
  const [sectionEdits, setSectionEdits] = useState<Record<string, string>>(saved.edits?.sections ?? {});
  const [checklistEdit, setChecklistEdit] = useState<string[] | null>(saved.edits?.checklist ?? null);
  const [ticked, setTicked] = useState<Set<string>>(new Set(saved.edits?.ticked));
  const [title, setTitle] = useState(saved.edits?.title ?? "Website project brief (draft)");
  const [tab, setTab] = useState<Tab>("points");
  const [active, setActive] = useState<string | null>(null);
  const [trace, setTrace] = useState(saved.trace);
  const [lastReply, setLastReply] = useState<ReplyResult | null>(null);
  const undo = useRef<(() => void) | null>(null);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const sections = useMemo(
    () => buildBrief(items, review.update).map((s) => ({ ...s, text: sectionEdits[s.field] ?? s.text })),
    [items, sectionEdits, review.update],
  );
  const checklist = checklistEdit ?? buildChecklist(items);
  // "2. yes" points at the list the client saw, which may not be the list on screen now.
  const asked = (review.sent ?? []).map((id) => allQuestions.find((q) => q.id === id)).filter((q): q is Question => !!q);
  const scope = buildScope(title.replace(/ ?\(draft\)$/i, "").replace(/\bbrief\b/i, "scope"), items, questions);
  const doc = { title, sections, checklist: checklist.filter((c) => c.trim()), questions: sending };
  const count = (s: Status) => items.filter((i) => i.status === s).length;

  // Keep every edit in this browser, so a refresh loses nothing.
  const save = useRef(onChange);
  useEffect(() => {
    save.current = onChange;
  });
  useEffect(() => {
    save.current({ ...review, items, questions: allQuestions }, trace, { title, sections: sectionEdits, checklist: checklistEdit, ticked: [...ticked] });
  }, [review, trace, items, allQuestions, title, sectionEdits, checklistEdit, ticked]);

  function saveItems(next: Item[]) {
    // Questions follow the labels: answered ones go, new gaps appear, your wording stays.
    const planned = planQuestions(next, review.update);
    const planId = (q: Question) => q.id === `q-${q.field}`;
    const kept = allQuestions.filter((q) => !planId(q) || planned.some((p) => p.field === q.field));
    const before = new Set(planQuestions(items, review.update).map((q) => q.field));
    const added = planned.filter((p) => !before.has(p.field) && !kept.some((q) => q.id === p.id));
    const nextQuestions = [...kept, ...added];
    setItems(next);
    setQuestions(nextQuestions);
  }
  const patch = (id: string, change: Partial<Item>) => saveItems(items.map((i) => (i.id === id ? { ...i, ...change } : i)));

  function relabel(item: Item, status: Status) {
    if (status !== "confirmed") {
      patch(item.id, { status, why: `Marked ${status} by you.` });
      return;
    }
    // A label you raise is your word, not the client's, and the brief says so.
    patch(item.id, { status, source: "user", why: null, doubt: null, text: item.quote ? item.text : "" });
    if (!item.quote) focusSoon(`text-${item.id}`);
  }
  function addPoint() {
    const id = newId();
    saveItems([...items, { id, field: "features", text: "", status: "confirmed", quote: null, span: null, doubt: null, why: null, source: "user" }]);
    focusSoon(`text-${id}`);
  }
  const patchQuestion = (id: string, change: Partial<Question>) => setQuestions(allQuestions.map((q) => (q.id === id ? { ...q, ...change } : q)));
  function addQuestion() {
    const id = newId();
    setQuestions([...allQuestions, { id, field: "other", text: "", blocking: false, send: true }]);
    focusSoon(`question-${id}`);
  }
  function takeReply(result: ReplyResult) {
    const before = { review, items, allQuestions, sectionEdits, checklistEdit, trace };
    undo.current = () => {
      setReview(before.review);
      setItems(before.items);
      setQuestions(before.allQuestions);
      setSectionEdits(before.sectionEdits);
      setChecklistEdit(before.checklistEdit);
      setTrace(before.trace);
      setLastReply(null);
    };
    const next = result.review;
    setReview({ ...next, sent: undefined });
    setItems(next.items);
    setQuestions(next.questions);
    setTrace([...trace, ...result.trace]);
    // A section you rewrote by hand would hide the client's new answer, so it goes back to the generated text.
    setSectionEdits(Object.fromEntries(Object.entries(sectionEdits).filter(([f]) => !result.fields.some((x) => x === f))));
    if (checklistEdit) {
      const had = buildChecklist(items);
      setChecklistEdit([...checklistEdit, ...buildChecklist(next.items).filter((t) => !had.includes(t))]);
    }
    setLastReply(result);
  }
  const rememberSent = () => setReview({ ...review, sent: sending.map((q) => q.id) });
  const message = () => questionsToMessage(sending, !!review.replies?.length);
  function moveTab(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    setTab(next);
    tabRefs.current[next]?.focus();
  }
  function tick(c: string) {
    const next = new Set(ticked);
    if (!next.delete(c)) next.add(c);
    setTicked(next);
  }

  const tabLabel: Record<Tab, string> = { points: `Points (${items.length})`, brief: "Brief", questions: `Questions (${questions.length})` };

  return (
    <main className="mx-auto max-w-7xl px-4 pb-20 sm:px-8">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
        <p className="text-lg font-bold tracking-tight">BriefReady</p>
        <button type="button" onClick={onBack} className="underline decoration-line underline-offset-4 hover:decoration-lamp">Review another request</button>
        <div className="flex flex-wrap gap-3 sm:ml-auto">
          <CopyButton label="Copy brief" getText={() => briefToText(doc)} />
          <CopyButton label="Copy message for client" getText={message} onCopied={rememberSent} disabled={sending.length === 0} primary />
        </div>
      </header>

      <h1 className="text-[clamp(1.6rem,3.5vw,2.5rem)] leading-tight font-extrabold tracking-[-0.025em]">
        <span className="whitespace-nowrap text-said">{count("confirmed")} confirmed</span>, <span className="whitespace-nowrap text-lamp">{count("unclear")} unclear</span>,{" "}
        <span className="whitespace-nowrap text-gap">{count("missing")} missing</span>
      </h1>
      {review.notice && <p className="mt-3 max-w-3xl rounded-lg border border-lamp/40 bg-lamp/10 px-4 py-3">{review.notice}</p>}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[5fr_7fr]">
        <section aria-labelledby="original" className="rounded-2xl bg-panel p-5 lg:sticky lg:top-5">
          <h2 id="original" className="font-semibold">What the client wrote</h2>
          <div className="mt-3 max-h-[60vh] overflow-y-auto font-theirs text-lg leading-loose whitespace-pre-wrap">
            <Highlighted text={review.request} items={items.filter((i) => !i.reply)} active={active} onActive={setActive} />
          </div>
          {review.replies?.map((r, n) => (
            <div key={n} className="mt-5 border-t border-line pt-4">
              <h3 className="font-semibold">{n ? `Reply ${n + 1}` : "Their reply"}</h3>
              <div className="mt-2 max-h-[40vh] overflow-y-auto font-theirs text-lg leading-loose whitespace-pre-wrap">
                <Highlighted text={r} items={items.filter((i) => i.reply?.n === n)} active={active} onActive={setActive} />
              </div>
            </div>
          ))}
          {trace.length > 0 && (
            <details className="mt-5 border-t border-line pt-4 text-sm">
              <summary className="font-medium">How this was checked</summary>
              <ol className="mt-2 space-y-1">{trace.map((s, i) => <TraceLine key={i} step={s} />)}</ol>
            </details>
          )}
        </section>

        <div className="min-w-0">
          <div role="tablist" aria-label="Review results" onKeyDown={moveTab} className="flex gap-1 border-b border-line">
            {TABS.map((t) => (
              <button
                key={t}
                ref={(el) => {
                  tabRefs.current[t] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={`panel-${t}`}
                tabIndex={tab === t ? 0 : -1}
                onClick={() => setTab(t)}
                className="-mb-px border-b-2 border-transparent px-3 py-2.5 font-semibold text-dim hover:text-paper aria-selected:border-lamp aria-selected:text-paper sm:px-4"
              >
                {tabLabel[t]}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-5">
            {tab === "points" && (
              <div className="space-y-8">
                {STATUS_ORDER.map((s) => {
                  const mine = items.filter((i) => i.status === s);
                  return (
                    <section key={s} aria-labelledby={`group-${s}`}>
                      <h2 id={`group-${s}`} className={`text-xl font-bold ${STATUS[s].text}`}>{STATUS[s].label}</h2>
                      <p className="text-sm text-dim">{STATUS[s].help}</p>
                      {mine.length === 0 && (
                        <p className="mt-3 text-dim">{s === "confirmed" ? "Nothing in this request is firm yet. Send the questions first." : "Nothing here."}</p>
                      )}
                      <ul className="mt-2">
                        {mine.map((i) => (
                          <ItemRow
                            key={i.id}
                            item={i}
                            active={active === i.id}
                            onActive={setActive}
                            onText={(text) => patch(i.id, { text, source: "user" })}
                            onStatus={(status) => relabel(i, status)}
                            onField={(field) => patch(i.id, { field })}
                            onRemove={() => saveItems(items.filter((x) => x.id !== i.id))}
                          />
                        ))}
                      </ul>
                      {s === "confirmed" && <button type="button" onClick={addPoint} className={`mt-3 ${smallButton}`}>Add a point</button>}
                    </section>
                  );
                })}
              </div>
            )}

            {tab === "brief" && (
              <div>
                <label className="sr-only" htmlFor="brief-title">Brief title</label>
                <input id="brief-title" value={title} onChange={(e) => setTitle(e.target.value)} className={`-ml-2 w-full text-2xl font-bold ${inputStyle}`} />
                <dl className="mt-3">
                  {sections.map((s) => {
                    const edited = sectionEdits[s.field] !== undefined;
                    return (
                      <div key={s.field} className="grid gap-x-4 border-t border-line py-3 sm:grid-cols-[10rem_1fr]">
                        <dt className="py-1 font-semibold"><label htmlFor={`brief-${s.field}`}>{s.label}</label></dt>
                        <dd className="min-w-0">
                          <textarea
                            id={`brief-${s.field}`}
                            rows={Math.max(1, s.text.split("\n").length)}
                            value={s.text}
                            onChange={(e) => setSectionEdits({ ...sectionEdits, [s.field]: e.target.value })}
                            className={`grow-text -ml-2 block w-full ${inputStyle} ${!edited && !s.settled ? "text-lamp" : ""}`}
                          />
                          {edited && (
                            <button
                              type="button"
                              onClick={() => setSectionEdits(Object.fromEntries(Object.entries(sectionEdits).filter(([f]) => f !== s.field)))}
                              className="mt-1 text-sm text-dim underline underline-offset-4"
                            >
                              Undo my edit
                            </button>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>

                <h2 className="mt-8 text-xl font-bold">Deliverables checklist</h2>
                <p className="text-sm text-dim">Confirmed items only.</p>
                {checklist.length === 0 && <p className="mt-3 text-lamp">{TBC}</p>}
                <ul className="mt-2">
                  {checklist.map((c, n) => (
                    <li key={n} className="flex items-center gap-3 border-t border-line py-1.5">
                      <input type="checkbox" aria-label={`Done: ${c}`} checked={ticked.has(c)} onChange={() => tick(c)} className="size-5 accent-said" />
                      <input aria-label={`Deliverable ${n + 1}`} value={c} onChange={(e) => setChecklistEdit(checklist.with(n, e.target.value))} className={`w-full ${inputStyle}`} />
                      <RemoveButton label={`Remove ${c || "this deliverable"}`} onClick={() => setChecklistEdit(checklist.toSpliced(n, 1))} />
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => setChecklistEdit([...checklist, ""])} className={`mt-3 ${smallButton}`}>Add a deliverable</button>

                <div className="mt-8 flex flex-wrap gap-3">
                  <CopyButton label="Copy brief as text" getText={() => briefToText(doc)} primary />
                  <CopyButton label="Copy as Markdown" getText={() => briefToMarkdown(doc)} />
                </div>

                <section aria-labelledby="scope" className="mt-10 rounded-2xl bg-panel p-5">
                  <h2 id="scope" className="text-xl font-bold">Scope to agree with the client</h2>
                  <p className={scope.openEssentials ? "text-lamp" : "text-said"}>
                    {scope.openEssentials
                      ? `Draft: ${scope.openEssentials} ${scope.openEssentials === 1 ? "decision" : "decisions"} that can change the price or date still open.`
                      : "Ready to send. Every price and date decision is settled."}
                  </p>
                  <p className="mt-1 text-sm text-dim">Built from your points, with the client&apos;s words as proof. Edits made in the brief above don&apos;t change it.</p>
                  <pre className="mt-4 max-h-96 overflow-y-auto font-sans break-words whitespace-pre-wrap">{scopeToText(scope, items)}</pre>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <CopyButton label="Copy scope" getText={() => scopeToText(scope, items)} primary />
                    <CopyButton label="Copy scope as Markdown" getText={() => scopeToMarkdown(scope, items)} />
                  </div>
                </section>
              </div>
            )}

            {tab === "questions" && (
              <div>
                {questions.length === 0 && <p>No open questions. The brief is ready to share.</p>}
                {QUESTION_GROUPS.map((g) => {
                  const mine = questions.filter((q) => q.blocking === g.blocking);
                  if (mine.length === 0) return null;
                  return (
                    <section key={g.title} aria-labelledby={g.id} className="mb-8">
                      <h2 id={g.id} className="text-xl font-bold">{g.title}</h2>
                      <p className="text-sm text-dim">{g.help}</p>
                      <ul className="mt-2">
                        {mine.map((q) => (
                          <li key={q.id} className="grid grid-cols-[1.25rem_1fr_auto] gap-x-3 border-t border-line py-3">
                            <input
                              type="checkbox"
                              aria-label={`Send: ${q.text || "new question"}`}
                              checked={q.send}
                              onChange={() => patchQuestion(q.id, { send: !q.send })}
                              className="mt-0.5 size-5 accent-lamp"
                            />
                            <div className="min-w-0">
                              <label htmlFor={`question-${q.id}`} className="block text-sm text-dim">
                                {fieldLabel(q.field)}
                                {q.id.startsWith("about-") && ", suggested by AI"}
                              </label>
                              <textarea
                                id={`question-${q.id}`}
                                rows={1}
                                value={q.text}
                                onChange={(e) => patchQuestion(q.id, { text: e.target.value })}
                                className={`grow-text -ml-2 block w-full ${inputStyle} ${q.send ? "" : "text-dim"}`}
                              />
                            </div>
                            <RemoveButton label={`Remove question: ${q.text || "new question"}`} onClick={() => setQuestions(allQuestions.filter((x) => x.id !== q.id))} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
                <button type="button" onClick={addQuestion} className={smallButton}>Add a question</button>

                <section aria-labelledby="message" className="mt-8 rounded-2xl bg-panel p-5">
                  <h2 id="message" className="text-xl font-bold">Message for the client</h2>
                  <p className="text-sm text-dim">Paste it into WhatsApp or email. Only ticked questions are included.</p>
                  {sending.length > 0
                    ? <p className="mt-4 break-words whitespace-pre-wrap">{message()}</p>
                    : <p className="mt-4 text-lamp">Tick at least one question to build the message.</p>}
                  <div className="mt-5"><CopyButton label="Copy message" getText={message} onCopied={rememberSent} disabled={sending.length === 0} primary /></div>
                </section>
                <ReplyBox review={{ ...review, items, questions: allQuestions }} sent={asked.length ? asked : sending} last={lastReply} onResult={takeReply} onUndo={() => undo.current?.()} />
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
