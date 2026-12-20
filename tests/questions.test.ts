import { describe, expect, it } from "vitest";
import { buildChecklist, tickDefaults } from "../src/lib/briefready/compose";
import { reviewRequest } from "../src/lib/briefready/graph";
import type { Model } from "../src/lib/briefready/model";
import { stillFits } from "../src/lib/briefready/specific";
import { Question } from "../src/lib/briefready/types";

const POTTERY = "Hey need a website for our pottery studio. People should book weekend classes, max 8 per batch. Pay at the studio, no online payments. I can send photos. Hoping to launch next month. How much?";
const point = (field: string, text: string) => ({ field, text, quote: text, unclear_reason: null });
const POINTS = [
  point("purpose", "pottery studio"), point("features", "book weekend classes"), point("features", "max 8 per batch"),
  point("payments", "Pay at the studio, no online payments"), point("content", "I can send photos"),
];

/** Answers by what is asked for, like the real model, and counts the calls. */
function fake(points: unknown[], specific: unknown) {
  const calls: string[] = [];
  const model: Model = {
    async json({ system, prompt, schema }) {
      calls.push(prompt);
      if (system.includes("reword questions")) return schema.parse({ questions: [], specific });
      if (system.includes("settles specific decisions")) return schema.parse({ answers: [] });
      return schema.parse({ points });
    },
  };
  return { model, calls };
}
const about = (words: string, text: string) => ({ about: words, text });
const ask = async (specific: unknown, request = POTTERY, points: unknown[] = POINTS) => {
  const { model, calls } = fake(points, specific);
  const review = await reviewRequest(request, model);
  return { review, calls, texts: review.questions.map((q) => q.text) };
};

const GOOD = [
  about("max 8 per batch", "Should bookings close automatically once eight people register for a batch?"),
  about("book weekend classes", "Should bookings be confirmed immediately or approved by you first?"),
  about("book weekend classes", "Who will manage the available class dates and timings?"),
];

describe("project-specific questions", () => {
  it("offers them as optional, after the price and date questions, without dropping a gap", async () => {
    const { review, calls, texts } = await ask(GOOD);
    expect(review.questions.filter((q) => q.blocking).map((q) => q.field)).toEqual(["pages", "deadline", "budget"]);
    expect(review.questions.filter((q) => q.send).map((q) => q.field)).toEqual(["pages", "deadline", "budget"]);
    expect(texts.slice(3, 6)).toEqual(GOOD.map((g) => g.text));
    expect(review.questions.slice(6).map((q) => q.field)).toEqual(["hosting", "done", "design", "maintenance"]);
    // Same three calls as before: read, check gaps, word the questions.
    expect(calls).toHaveLength(3);
  });

  it.each([
    ["isn't tied to the client's words", about("loyalty points", "Should customers collect loyalty points after each class?")],
    ["suggests something ruled out", about("book weekend classes", "Should customers pay a deposit online when they book?")],
    ["names a ruled-out service", about("book weekend classes", "Should Razorpay collect the class fee?")],
    ["asks what the client already said", about("max 8 per batch", "How many people can join each batch?")],
    ["repeats a confirmed point", about("book weekend classes", "Should people book weekend classes?")],
    ["invents a number", about("max 8 per batch", "Should the waiting list hold 5 people?")],
    ["invents a number in words", about("max 8 per batch", "Should the waiting list hold five people?")],
    ["promises work", about("book weekend classes", "We will build a booking calendar, is that fine?")],
    ["asks a checklist question again", about("book weekend classes", "What budget do you have for the booking system?")],
    ["isn't a question", about("book weekend classes", "Bookings need a confirmation email.")],
  ])("drops one that %s", async (_, bad) => {
    const { texts } = await ask([bad]);
    expect(texts).not.toContain(bad.text);
  });

  it("doesn't ask how a thing works while the client contradicts themselves about it", async () => {
    const request = "Soap store with a cart. No login required, but every customer must sign in before ordering.";
    const points = [point("features", "cart"), point("features", "No login required"), point("features", "every customer must sign in before ordering")];
    const bad = [about("every customer must sign in", "Should customers sign in with a password or a code?"), about("cart", "Should the cart be saved when customers sign in again?")];
    const good = about("cart", "Should the cart show delivery charges before checkout?");
    const { texts, review } = await ask([...bad, good], request, points);
    expect(texts.filter((t) => bad.some((b) => b.text === t))).toEqual([]);
    expect(review.questions.find((q) => !q.blocking)?.text).toBe(good.text);
    expect(texts.some((t) => t.includes("Which one is right?"))).toBe(true);
  });

  it("lists one put-off thing once, even when it's filed twice", async () => {
    const { review } = await ask([], "Cake shop website. We'll add a blog in phase two.", [point("features", "We'll add a blog in phase two"), point("pages", "We'll add a blog in phase two")]);
    expect(review.items.filter((i) => i.text.includes("blog"))).toHaveLength(1);
  });

  it("drops a second question that asks the same thing", async () => {
    const twin = about("book weekend classes", "Should bookings be approved by you or confirmed immediately?");
    const { texts } = await ask([GOOD[1], twin]);
    expect(texts).toContain(GOOD[1].text);
    expect(texts).not.toContain(twin.text);
  });

  it("doesn't ask how many when the client gave the number", async () => {
    const bad = about("12 events", "How many events will there be?");
    const good = about("12 events", "Are there registration limits for each event?");
    const { texts } = await ask([bad, good], "Need a registration page for 12 events at our college fest.", [point("features", "registration page for 12 events")]);
    expect(texts).not.toContain(bad.text);
    expect(texts).toContain(good.text);
  });

  it("works for Hinglish and Manglish messages", async () => {
    const q = about("admission enquiry vannal whatsapp il kittanam", "Should each enquiry go to one WhatsApp number or to different teachers?");
    const { review } = await ask([q], "Tuition centre website venam. admission enquiry vannal whatsapp il kittanam.", [point("features", "admission enquiry vannal whatsapp il kittanam")]);
    expect(review.questions.find((x) => !x.blocking)?.text).toBe(q.text);
  });

  it("doesn't suggest features when the client only named the business", async () => {
    const { texts } = await ask([about("my gym", "Should members be able to book gym classes?")], "Need a website for my gym.", [point("purpose", "my gym")]);
    expect(texts.some((t) => t.includes("gym classes"))).toBe(false);
  });

  it("asks nothing specific when the message says too little", async () => {
    const { review } = await ask([about("website", "Should customers track their orders?")], "Need a website quickly", []);
    expect(review.questions.every((q) => q.id === `q-${q.field}`)).toBe(true);
  });

  it.each([["missing", undefined], ["broken", "oops"], ["half broken", [{ about: 1 }]]])("keeps the normal questions when the suggestions are %s", async (_, specific) => {
    const { review } = await ask(specific);
    expect(review.mode).toBe("agent");
    expect(review.questions.map((q) => q.field)).toEqual(["pages", "deadline", "budget", "hosting", "done", "design", "maintenance"]);
  });

  it("starts the message with optional questions when nothing essential is open", async () => {
    const q = (id: string) => ({ id, field: "design" as const, text: "Any colours?", blocking: false, send: false });
    expect(tickDefaults(["a", "b", "c", "d", "e", "f"].map(q)).map((x) => x.send)).toEqual([true, true, true, true, true, false]);
  });

  it("still sends every question in a review saved before questions could be ticked", () => {
    expect(Question.parse({ id: "a", field: "pages", text: "Which pages?", blocking: true }).send).toBe(true);
  });

  it("falls back to the normal questions when the AI is down", async () => {
    const down: Model = { json: async () => { throw new Error("down"); } };
    for (const model of [down, null]) {
      const { mode, questions, items } = await reviewRequest(POTTERY, model);
      expect(mode).toBe("rules");
      expect(questions.map((q) => q.field)).toEqual(expect.arrayContaining(["pages", "budget", "features"]));
      expect(items.find((i) => i.field === "payments")).toMatchObject({ status: "confirmed", text: "Pay at the studio, no online payments" });
      expect(buildChecklist(items)).toEqual([]);
    }
  });

  it("follows the freelancer's corrections, and comes back when they undo them", async () => {
    const { review } = await ask(GOOD);
    const q = review.questions.find((x) => x.text === GOOD[0].text)!;
    const batch = review.items.find((i) => i.text === "Max 8 per batch")!;
    const edit = (text: string) => review.items.map((i) => (i.id === batch.id ? { ...i, text, source: "user" as const } : i));
    expect(stillFits(q, review.items)).toBe(true);
    expect(stillFits(q, review.items.filter((i) => i.id !== batch.id))).toBe(false);
    expect(stillFits(q, edit("No batch limit needed"))).toBe(false);
    expect(stillFits(q, edit("Max 8 people register per batch, bookings close automatically"))).toBe(false);
    expect(stillFits(q, edit("Max 8 per batch"))).toBe(true);
  });
});
