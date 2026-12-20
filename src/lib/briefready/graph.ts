import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { checklistFor } from "./checklist";
import { planQuestions, tickDefaults } from "./compose";
import { maskContacts } from "./mask";
import type { Model } from "./model";
import {
  AUDIT_SYSTEM, Audit, EXTRACT_SYSTEM, Extraction, WORDING_SYSTEM, Wording,
  auditPrompt, repairPrompt, wordingPrompt, wrap, type Point,
} from "./prompts";
import { isSafeRewording } from "./rewording";
import { scopeByRules, settleScope } from "./scope";
import { combine, pickSpecific, suggestsExcluded } from "./specific";
import { asksPrice, findFacts, findVague, projectHint } from "./rules";
import type { FieldId, Item, Question, Review, Scope, Span, TraceStep } from "./types";
import { leftOut, settlesDecision } from "./stance";
import { verify } from "./verifier";

type Failure = { point: Point; problem: string; notFound: boolean; span: Span | null };

const replace = <T>(initial: () => T) => Annotation<T>({ reducer: (_, next) => next, default: initial });

const BriefState = Annotation.Root({
  /** Original request with contacts masked. Offsets match the original. */
  text: replace<string>(() => ""),
  points: replace<Point[]>(() => []),
  items: replace<Item[]>(() => []),
  failures: replace<Failure[]>(() => []),
  lost: replace<Point[]>(() => []),
  repaired: replace<boolean>(() => false),
  modelUp: replace<boolean>(() => false),
  scope: replace<Scope>(() => "related"),
  update: replace<boolean>(() => false),
  questions: replace<Question[]>(() => []),
});
type S = typeof BriefState.State;

const overlaps = (a: Span | null, b: Span | null) => !!a && !!b && a[0] < b[1] && b[0] < a[1];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function newId() {
  return crypto.randomUUID().slice(0, 8);
}

/** Same decision, same words: keep one. If they disagree, the cautious one wins. */
function addItem(items: Item[], next: Item): Item[] {
  // "Blog in phase two" filed under both pages and features is still one thing to leave out.
  if (next.status === "confirmed" && leftOut(next) && items.some((i) => i.field !== next.field && i.status === "confirmed" && leftOut(i) && i.span?.join() === next.span?.join())) return items;
  // "Maybe a blog" under both pages and features would be asked about twice.
  const listed = (i: Item) => i.status === "unclear" && i.doubt === "maybe" && ["pages", "features", "other"].includes(i.field);
  if (listed(next) && items.some((i) => i.field !== next.field && listed(i) && overlaps(i.span, next.span))) return items;
  const twin = items.findIndex(
    (i) => i.field === next.field &&
      (overlaps(i.span, next.span) || (i.status === next.status && i.text.toLowerCase() === next.text.toLowerCase())),
  );
  if (twin === -1) return [...items, next];
  if (items[twin].status === "confirmed" && next.status === "unclear") return items.with(twin, next);
  // "Pay at the studio" must not swallow "pay at the studio, no online payments".
  if (items[twin].status === "confirmed" && next.status === "confirmed" && leftOut(next) && !leftOut(items[twin])) return items.with(twin, next);
  return items;
}

export async function reviewRequest(
  request: string,
  model: Model | null,
  emit: (step: TraceStep) => void = () => {},
  /** The user saw the warning and wants a brief anyway. */
  anyway = false,
): Promise<Review> {
  const step = (node: string, kind: TraceStep["kind"], message: string) => emit({ node, kind, message });
  let modelError = false;
  /** Points whose quote never addresses the decision the model filed them under. */
  const offTopic = new Set<string>();

  /* Tier 1: rules. Every request, no AI. */
  async function rules(s: S): Promise<Partial<S>> {
    const vague = findVague(s.text);
    step("Rules", vague.length ? "warn" : "ok",
      vague.length ? `${plural(vague.length, "vague word")}: ${vague.slice(0, 4).map((v) => `"${v.quote}"`).join(", ")}` : "No vague words found");
    return {};
  }

  /* Tier 2: the model proposes. */
  async function extract(s: S): Promise<Partial<S>> {
    if (!model) return { modelUp: false, scope: scopeByRules(s.text) };
    step("Extractor", "info", "Reading the request");
    try {
      const found = await model.json({ system: EXTRACT_SYSTEM, prompt: wrap(s.text), schema: Extraction });
      const scope = settleScope(found.scope, s.text);
      if (scope !== "related") step("Scope check", "warn", scope === "unsure" ? "Not clear that this is about a website" : "This doesn't look like a website project");
      if (scope === "unrelated" && !anyway) return { modelUp: true, scope };
      const { points } = found;
      step("Extractor", "ok", `${plural(points.length, "point")} proposed, each with a quote`);
      if (found.existing_site) step("Scope check", "info", "Changes to an existing site, so settled questions are skipped");
      return { points, modelUp: true, scope, update: found.existing_site };
    } catch {
      modelError = true;
      step("Extractor", "warn", "The AI model didn't answer. Continuing with rules only");
      return { modelUp: false, scope: scopeByRules(s.text) };
    }
  }

  /* Code decides. */
  async function verifyQuotes(s: S): Promise<Partial<S>> {
    let items = s.items;
    const failures: Failure[] = [];
    let passed = 0;
    for (const point of s.points) {
      if (point.field === "budget" && asksPrice(point.quote)) continue;
      // A point that only repeats a vague word adds nothing: the rules tier already has it.
      const bare = point.quote.trim().toLowerCase();
      if (findVague(point.quote).some((v) => v.quote.toLowerCase() === bare)) continue;
      const v = verify(s.text, point);
      if (!v.ok) {
        failures.push(
          v.reason === "not-found"
            ? { point, notFound: true, span: null, problem: "The quote isn't in the request." }
            : { point, notFound: false, span: v.span, problem: `The quote doesn't contain: ${v.words.join(", ")}.` },
        );
        continue;
      }
      passed++;
      // The model may lower a status, never raise it.
      const doubt = v.status === "confirmed" ? point.unclear_reason : null;
      const id = newId();
      if (v.offTopic) offTopic.add(id);
      items = addItem(items, {
        id, field: point.field, text: sentence(v.text.trim()), status: doubt ? "unclear" : v.status,
        quote: v.quote, span: v.span, why: v.why ?? doubt, doubt: v.doubt, source: "model",
      });
    }
    if (s.points.length) step("Quote Verifier", failures.length ? "warn" : "ok",
      failures.length ? `${passed} passed, ${failures.length} failed${s.repaired ? " again" : ". Asking once more"}` : `${plural(passed, "quote")} found and supported`);

    if (!s.repaired) return { items, failures };

    // Second failure: a real quote becomes Unclear, an invented one becomes a question at most.
    const lost: Point[] = [];
    for (const f of failures) {
      if (f.notFound || !f.span) lost.push(f.point);
      else {
        const quote = s.text.slice(...f.span);
        items = addItem(items, {
          id: newId(), field: f.point.field, text: sentence(quote), status: "unclear", quote, span: f.span,
          why: `These words don't fully support "${f.point.text}".`, doubt: null, source: "model",
        });
      }
    }
    return { items, failures: [], lost };
  }

  async function repair(s: S): Promise<Partial<S>> {
    try {
      const { points } = await model!.json({ system: EXTRACT_SYSTEM, prompt: repairPrompt(s.text, s.failures), schema: Extraction });
      return { points, repaired: true };
    } catch {
      return { points: s.failures.map((f) => f.point), repaired: true };
    }
  }

  /** Rule findings fill what the model missed. They pass the same verifier. */
  async function mergeRules(s: S): Promise<Partial<S>> {
    let items = s.items;
    let found = 0;
    for (const f of findFacts(s.text)) {
      if (items.some((i) => i.field === f.field && overlaps(i.span, f.span))) continue;
      const v = verify(s.text, { field: f.field, text: f.quote, quote: f.quote });
      if (!v.ok) continue;
      found++;
      items = addItem(items, { id: newId(), field: f.field, text: sentence(v.text), status: v.status, quote: v.quote, span: v.span, why: v.why, doubt: v.doubt, source: "rules" });
    }
    for (const h of findVague(s.text)) {
      if (items.some((i) => i.status === "unclear" && i.field === h.field && overlaps(i.span, h.span))) continue;
      items = [...items, { id: newId(), field: h.field, text: sentence(h.quote), status: "unclear", quote: h.quote, span: h.span, why: h.why, doubt: null, source: "rules" }];
    }
    // "Online ordering" filed under Payments would hide that payments were never mentioned.
    items = items.filter((i) => !offTopic.has(i.id) || !items.some((o) => o.field !== i.field && !offTopic.has(o.id) && overlaps(o.span, i.span)));
    if (found) step("Rules", "ok", `${plural(found, "fact")} ${s.modelUp ? "added that the model missed" : "quoted by pattern matching"}`);
    return { items };
  }

  async function auditGaps(s: S): Promise<Partial<S>> {
    let items = s.items;
    const checklist = checklistFor(s.update);
    const named = (id: FieldId) => checklist.find((d) => d.id === id)!;
    const open = () => checklist.filter((d) => !items.some((i) => i.field === d.id && (i.status !== "confirmed" || settlesDecision(i)))).map((d) => d.id);
    if (s.modelUp && model && open().length) {
      try {
        const asked = open();
        const { answers } = await model.json({ system: AUDIT_SYSTEM, prompt: auditPrompt(s.text, asked), schema: Audit });
        for (const a of answers) {
          if (!a.quote || !a.text || !asked.includes(a.field) || (a.field === "budget" && asksPrice(a.quote))) continue;
          const v = verify(s.text, { field: a.field, text: a.text, quote: a.quote });
          if (v.ok && v.offTopic && items.some((i) => overlaps(i.span, v.span))) continue;
          if (v.ok) items = addItem(items, { id: newId(), field: a.field, text: sentence(v.text), status: v.status, quote: v.quote, span: v.span, why: v.why, doubt: v.doubt, source: "model" });
        }
      } catch {
        step("Gap Auditor", "info", "Checked with rules only");
      }
    }
    const missing = open();
    items = [...items, ...missing.map((id): Item => ({
      id: newId(), field: id, text: named(id).label, status: "missing", quote: null, span: null, why: named(id).missing, doubt: null, source: "rules",
    }))];
    step("Gap Auditor", missing.length ? "warn" : "ok",
      missing.length ? `${missing.length} of ${checklist.length} decisions missing` : "Every decision is mentioned");
    return { items };
  }

  async function plan(s: S): Promise<Partial<S>> {
    // Code picks and orders the checklist questions, and the model may only reword them.
    // In the same call the model suggests questions about this project, and code decides which ones may be asked.
    let questions = planQuestions(s.items, s.update);
    if (s.modelUp && model && questions.length) {
      try {
        const known = s.items.filter((i) => i.status === "confirmed");
        const prompt = wordingPrompt(s.text, questions, known.filter((i) => !leftOut(i)).map((i) => i.text), known.filter(leftOut).map((i) => i.text));
        const { questions: worded, specific } = await model.json({ system: WORDING_SYSTEM, prompt, schema: Wording });
        questions = questions.map((q) => {
          const w = worded.find((x) => x.field === q.field)?.text.trim();
          return w && isSafeRewording(w, q.text, s.text) && (!suggestsExcluded(w, s.items) || suggestsExcluded(q.text, s.items)) ? { ...q, text: w } : q;
        });
        const picked = pickSpecific(specific, s.text, s.items, questions);
        if (picked.length) step("Question Planner", "ok", `${plural(picked.length, "question")} about this project, ${specific.length - picked.length} suggestions not used`);
        questions = combine(picked, questions);
      } catch {
        // The template wording is already usable.
      }
    }
    for (const p of s.lost.slice(0, 1)) {
      questions = [...questions, { id: `q-lost-${newId()}`, field: p.field, blocking: false, send: false, text: `Is "${p.text}" part of this project? I couldn't find it in your message.` }];
    }
    step("Question Planner", "ok", `${plural(questions.length, "question")}, ${questions.filter((q) => q.blocking).length} that can change price or date`);
    return { questions: tickDefaults(questions) };
  }

  const graph = new StateGraph(BriefState)
    .addNode("rules", rules)
    .addNode("extract", extract)
    .addNode("verify", verifyQuotes)
    .addNode("repair", repair)
    .addNode("merge", mergeRules)
    .addNode("audit", auditGaps)
    .addNode("plan", plan)
    .addEdge(START, "rules")
    .addEdge("rules", "extract")
    .addConditionalEdges("extract", (s) => (s.scope === "unrelated" && !anyway ? END : s.modelUp ? "verify" : "merge"), ["verify", "merge", END])
    .addConditionalEdges("verify", (s) => (s.failures.length && !s.repaired ? "repair" : "merge"), ["repair", "merge"])
    .addEdge("repair", "verify")
    .addEdge("merge", "audit")
    .addEdge("audit", "plan")
    .addEdge("plan", END)
    .compile();

  const { masked, count } = maskContacts(request);
  if (count) step("Input guard", "ok", `${plural(count, "phone number or email", "phone numbers or emails")} hidden from the AI`);

  const out = await graph.invoke({ text: masked });

  if (out.scope === "unrelated" && !anyway) return { request, mode: "agent", scope: "unrelated", update: false, notice: null, items: [], questions: [] };

  const hint = projectHint(masked);
  const notices: string[] = [];
  if (modelError) notices.push("The AI model didn't answer, so this review uses rules only. Check it against the request before you send it.");
  else if (!out.modelUp) notices.push("This review uses rules only. It catches vague words, dates, amounts and common features, but it can miss unusual requirements.");
  if (hint !== "website") notices.push(`This looks like ${hint === "app" ? "an app" : "a branding"} request. Only the website checklist is available so far, so some missing items may not apply.`);
  else if (out.scope === "unrelated") notices.push("This doesn't look like a website project, so most of this brief may not apply.");
  else if (out.scope === "unsure") notices.push("I can't tell yet if this is about a website. Ask the client what they want built, or add more of the message and review it again.");

  // Show the client's real words, including contacts that were hidden from the model.
  const restore = (i: Item): Item => {
    if (!i.span || !i.quote?.includes("#")) return i;
    const quote = request.slice(...i.span);
    return { ...i, quote, text: i.text.includes("#") ? sentence(quote) : i.text };
  };
  const position = (i: Item) => i.span?.[0] ?? Number.MAX_SAFE_INTEGER;
  return {
    request,
    mode: out.modelUp ? "agent" : "rules",
    scope: out.scope,
    update: out.update,
    notice: notices.join(" ") || null,
    items: out.items.map(restore).sort((a, b) => position(a) - position(b)),
    questions: out.questions,
  };
}

export type { FieldId };
