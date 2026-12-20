import { geminiSchema } from "../src/lib/briefready/model";
import { Extraction } from "../src/lib/briefready/prompts";
import { describe, expect, it } from "vitest";
import { REQUESTS } from "../eval/requests";
import { score, total } from "../eval/score";
import { briefToMarkdown, buildBrief, buildChecklist, planQuestions, questionsToMessage } from "../src/lib/briefready/compose";
import { reviewRequest } from "../src/lib/briefready/graph";
import { isSafeRewording } from "../src/lib/briefready/rewording";
import { decision } from "../src/lib/briefready/checklist";
import type { Model } from "../src/lib/briefready/model";

const REQ = "Need online ordering for my bakery, ASAP.";
const point = (field: string, text: string, quote: string, unclear_reason: string | null = null) => ({ field, text, quote, unclear_reason });

/** A fake model that plays back replies in order and records what it was sent. */
function fake(...replies: unknown[]) {
  const prompts: string[] = [];
  const model: Model = {
    async json({ prompt, schema }) {
      prompts.push(prompt);
      const r = replies.shift();
      if (r instanceof Error || r === undefined) throw r ?? new Error("no reply");
      return schema.parse(r);
    },
  };
  return { model, prompts };
}

describe("agent graph", () => {
  it("repairs a bad quote once, then confirms it", async () => {
    const { model, prompts } = fake(
      { points: [point("features", "Online ordering", "online orders please")] },
      { points: [point("features", "Online ordering", "online ordering")] },
    );
    const steps: string[] = [];
    const r = await reviewRequest(REQ, model, (s) => steps.push(`${s.node}:${s.kind}`));
    expect(prompts[1]).toContain("The quote isn't in the request");
    expect(r.items.find((i) => i.field === "features")).toMatchObject({ status: "confirmed", quote: "online ordering", source: "model" });
    expect(steps.filter((s) => s === "Quote Verifier:warn")).toHaveLength(1);
  });

  it("asks about a maybe once, even when the model files it twice", async () => {
    const text = "Website for my bakery with online ordering. Maybe a blog later.";
    const r = await reviewRequest(text, fake({ points: [point("pages", "Blog", "blog"), point("features", "Maybe a blog later", "Maybe a blog later")] }).model);
    expect(r.questions.filter((q) => q.text.includes("blog"))).toHaveLength(1);
  });

  it("never shows an invented requirement as a fact, even if the model repeats it", async () => {
    const lie = { points: [point("budget", "Rs 50,000", "budget of Rs 50,000")] };
    const r = await reviewRequest(REQ, fake(lie, lie).model);
    expect(r.items.filter((i) => i.field === "budget")).toMatchObject([{ status: "missing", quote: null }]);
    expect(JSON.stringify(r.items)).not.toContain("50,000");
  });

  it("turns a real quote with an unsupported claim into Unclear", async () => {
    const stretch = { points: [point("features", "Online ordering with delivery tracking", "online ordering")] };
    const r = await reviewRequest(REQ, fake(stretch, stretch).model);
    expect(r.items.find((i) => i.field === "features")).toMatchObject({ status: "unclear", text: "Online ordering" });
  });

  it("lets the model lower a status but not raise one", async () => {
    const r = await reviewRequest(REQ, fake({ points: [point("features", "Online ordering", "online ordering", "No detail on delivery")] }).model);
    expect(r.items.find((i) => i.field === "features")).toMatchObject({ status: "unclear", why: "No detail on delivery" });
    expect(r.items.find((i) => i.quote === "ASAP")).toMatchObject({ status: "unclear" });
  });

  it("keeps a decision missing when the model files another feature's words under it", async () => {
    const r = await reviewRequest(REQ, fake(
      { points: [point("payments", "Online ordering", "online ordering"), point("features", "Online ordering", "online ordering")] },
      { answers: [{ field: "payments", text: "Online ordering", quote: "online ordering" }] },
    ).model);
    expect(r.items.filter((i) => i.field === "payments")).toMatchObject([{ status: "missing" }]);
    expect(r.questions.some((q) => q.field === "payments")).toBe(true);
    expect(r.items.find((i) => i.field === "features")).toMatchObject({ status: "confirmed" });
  });

  it("falls back to rules when the model fails", async () => {
    const r = await reviewRequest(REQ, fake(new Error("down")).model);
    expect(r.mode).toBe("rules");
    expect(r.notice).toContain("didn't answer");
    expect(r.items.some((i) => i.status === "confirmed")).toBe(true);
    expect(r.questions.length).toBeGreaterThan(0);
  });

  it("hides contacts from the model and shows them to the user", async () => {
    const { model, prompts } = fake({ points: [] });
    const text = "Call 98470 12345. Need online ordering.";
    const r = await reviewRequest(text, model);
    expect(prompts.join()).not.toContain("98470");
    expect(r.request).toBe(text);
  });

  it("rejects rewordings that add numbers", () => {
    expect(isSafeRewording("Is ₹25000 fine for you?", "What is your budget?", REQ)).toBe(false);
    expect(isSafeRewording("What budget have you set aside for the bakery site?", "What is your budget?", REQ)).toBe(true);
  });

  // Real Gemini replies that lost part of the question.
  it.each([
    ["pages", "Which pages would you like to include on your shop's website, such as a home page or contact page?"],
    ["done", "How would you like to handle the final review process and any small adjustments needed before we launch?"],
    ["payments", "For the online ordering, which payment methods would you like to offer your customers?"],
    ["content", "Who will be responsible for providing the text, photos, and logo for the menu page?"],
  ] as const)("rejects a %s rewording that drops part of the question", (field, text) => {
    expect(isSafeRewording(text, decision(field)!.question, REQ)).toBe(false);
  });

  it.each([
    ["pages", "Which pages would you like on your bakery website, and how many do you need in total?"],
    ["done", "How will we decide the work is complete, and how many rounds of revisions should I include?"],
    ["payments", "Would you like customers to pay on the site, and if so, which payment methods should we offer?"],
  ] as const)("accepts a friendlier %s question that asks the same things", (field, text) => {
    expect(isSafeRewording(text, decision(field)!.question, REQ)).toBe(true);
  });

  it("keeps the client's quoted words and a no", () => {
    const original = 'I understand you don\'t need "online payment". Is that right?';
    expect(isSafeRewording('Do you need "online payment" on the site?', original, REQ)).toBe(false);
    expect(isSafeRewording('You said you do not need "online payment". Is that correct?', original, REQ)).toBe(true);
  });

  it("takes a plain no as settled, and still asks what the site must do", async () => {
    const r = await reviewRequest("Shop website. No login needed.", fake({ points: [point("features", "No login needed", "No login needed")] }).model);
    expect(r.items.find((i) => i.text === "No login needed")).toMatchObject({ status: "confirmed" });
    expect(r.questions.find((q) => q.field === "features")?.text).toContain("What must visitors be able to do");
    expect(r.questions.some((q) => q.text.includes("login"))).toBe(false);
  });

  it("asks who supplies the photos when the client says they should be nice", async () => {
    const r = await reviewRequest("Bakery website with some nice photos.", fake({ points: [point("content", "Some nice photos", "some nice photos")] }).model);
    expect(r.questions.find((q) => q.field === "content")?.text).toContain("Who will provide");
  });
});

describe("scope check", () => {
  const PAPERS = "6 citations needed. 2 papers on dyslexia, my own paper is there. I will give. Plagiarism report also.";
  const reply = (scope: string) => ({ scope, points: [point("content", "I will give", "I will give")] });

  it("stops after one call when the message is unrelated", async () => {
    const { model, prompts } = fake(reply("unrelated"));
    const r = await reviewRequest(PAPERS, model);
    expect(r).toMatchObject({ scope: "unrelated", request: PAPERS, items: [], questions: [] });
    expect(prompts).toHaveLength(1);
  });

  it("drafts a brief anyway when the user asks, with a notice", async () => {
    const r = await reviewRequest(PAPERS, fake(reply("unrelated")).model, undefined, true);
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.notice).toContain("doesn't look like a website project");
  });

  it("never blocks an unsure message, only adds a note", async () => {
    const r = await reviewRequest("I need something for my business.", fake(reply("unsure")).model);
    expect(r.questions.length).toBeGreaterThan(0);
    expect(r.notice).toContain("can't tell yet");
  });

  it.each(["Update our landing page with the new prices", "Need an app for my gym", "Logo for my bakery"])(
    "doesn't let the model block: %s", async (text) => {
      expect((await reviewRequest(text, fake(reply("unrelated")).model)).scope).toBe("unsure");
    });

  it("treats a missing or odd label as related", async () => {
    expect((await reviewRequest(REQ, fake({ points: [] }).model)).scope).toBe("related");
    expect((await reviewRequest(REQ, fake({ scope: "banana", points: [] }).model)).scope).toBe("related");
  });

  it("never blocks without a model", async () => {
    const r = await reviewRequest(PAPERS, null);
    expect(r.scope).toBe("unsure");
    expect(r.questions.length).toBeGreaterThan(0);
  });
});

describe("messages a freelancer wrote", () => {
  const text = (id: string) => REQUESTS.find((r) => r.id === id)!.text;
  const question = (r: { questions: { field: string; text: string }[] }, field: string) => r.questions.find((q) => q.field === field)?.text;

  it("doesn't take a question about our price as the client's budget", async () => {
    const r = await reviewRequest(text("detailing-studio"), fake({ points: [point("budget", "How much will it come approximately", "How much will it come approximately")] }).model);
    expect(r.items.filter((i) => i.field === "budget")).toMatchObject([{ status: "missing" }]);
    expect(question(r, "budget")).not.toContain("How much");
  });

  it("reads pinne as 'and also', not 'later'", async () => {
    const r = await reviewRequest(text("tuition-manglish"), fake({ points: [
      point("features", "Courses details okke idanam", "Courses details okke idanam"),
      point("features", "admission enquiry vannal whatsapp il kittanam", "admission enquiry vannal whatsapp il kittanam"),
    ] }).model);
    expect(r.items.filter((i) => i.field === "features").map((i) => i.status)).toEqual(["confirmed", "confirmed"]);
    const later = await reviewRequest("Shop website venam. Blog pinne mathi.", fake({ points: [point("pages", "Blog", "Blog")] }).model);
    expect(later.items.find((i) => i.quote === "Blog")?.status).toBe("unclear");
  });

  it("asks how to pay when some things are paid", async () => {
    const r = await reviewRequest(text("tech-fest"), fake({ points: [point("payments", "Some are paid and some are free", "Some are paid and some are free")] }).model);
    expect(question(r, "payments")).toContain("which methods");
  });

  it("asks if an amount is the limit", async () => {
    const r = await reviewRequest(text("insta-store"), fake({ points: [point("budget", "15k", "15k", "Asks if it is enough")] }).model);
    expect(question(r, "budget")).toBe('You wrote "15k". Is that the most you can spend, or is there some room?');
  });

  it("skips settled decisions when an existing site needs changes", async () => {
    const r = await reviewRequest(text("old-site-changes"), fake({ existing_site: true, points: [point("features", "Remove the old team members", "Remove the old team members")] }).model);
    expect(r.update).toBe(true);
    for (const f of ["pages", "payments", "purpose", "design"]) {
      expect(question(r, f)).toBeUndefined();
      expect(buildBrief(r.items, true).some((s) => s.field === f)).toBe(false);
    }
    expect(question(r, "hosting")).toContain("access");
  });
});

describe("brief", () => {
  it("marks everything unresolved as To be confirmed", async () => {
    const { items, questions } = await reviewRequest("Build a modern website quickly", null);
    const brief = buildBrief(items);
    expect(brief.every((s) => !s.settled && s.text.startsWith("To be confirmed"))).toBe(true);
    expect(buildChecklist(items)).toEqual([]);
    const md = briefToMarkdown({ title: "Draft", sections: brief, checklist: [], questions });
    expect(md).toContain('To be confirmed (the request says "quickly")');
    expect(questionsToMessage(questions)).toContain("1. ");
  });
  it("keeps first-person lines in the client's voice", async () => {
    const { items } = await reviewRequest("Website for my cafe. I will send the photos.", null);
    expect(buildBrief(items).find((s) => s.field === "content")?.text).toBe('Client: "I will send the photos"');
  });
  it("asks about every gap, blocking ones first, and starts with only those ticked", async () => {
    const { items } = await reviewRequest("need a website for my shop", null);
    const q = planQuestions(items);
    const open = new Set(items.filter((i) => i.status !== "confirmed").map((i) => i.field));
    expect(new Set(q.map((x) => x.field))).toEqual(open);
    expect(open.has("done") && open.has("maintenance")).toBe(true);
    expect(q.map((x) => x.blocking)).toEqual(q.map((_, n) => n < 5));
    expect(q.map((x) => x.send)).toEqual(q.map((x) => x.blocking));
  });
});

describe("labelled set, rules only (runs in CI)", async () => {
  const scores = [];
  for (const r of REQUESTS) scores.push(score(r, await reviewRequest(r.text, null)));
  const t = total(scores);
  it("has 32 requests", () => expect(REQUESTS).toHaveLength(32));
  it("keeps at least 80% of what clients rule out", () => expect(t.keptOut / t.ruledOut).toBeGreaterThanOrEqual(0.8));
  it("has 0 unsupported Confirmed items", () => expect(t.unsupported).toEqual([]));
  it("finds at least 80% of missing decisions", () => expect(t.missingRecall).toBeGreaterThanOrEqual(0.8));
  it("asks about every blocking gap", () => expect(t.blockingCoverage).toBe(1));
});

describe("geminiSchema", () => {
  it("drops array limits, which Gemini rejects, and keeps the rest", () => {
    const sent = JSON.stringify(geminiSchema(Extraction));
    expect(sent).not.toContain("maxItems");
    expect(sent).toContain("unclear_reason");
    expect(sent).not.toContain('"default"');
    expect((geminiSchema(Extraction) as { required: string[] }).required).toContain("scope");
  });
});
