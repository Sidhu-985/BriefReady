import { describe, expect, it } from "vitest";
import { buildBrief, buildChecklist, planQuestions } from "../src/lib/briefready/compose";
import { reviewRequest } from "../src/lib/briefready/graph";
import { leftOut } from "../src/lib/briefready/stance";
import type { FieldId, Item } from "../src/lib/briefready/types";
import { verify } from "../src/lib/briefready/verifier";

/** What the review says about a claim, and whether the point is something to leave out. */
function judge(request: string, field: FieldId, text: string, quote: string) {
  const v = verify(request, { field, text, quote });
  if (!v.ok) return v.reason;
  return v.status === "confirmed" ? { text: v.text, out: leftOut({ field, text: v.text }) } : `unclear:${v.doubt}`;
}

describe("a clear no is a confirmed exclusion", () => {
  it.each<[string, FieldId, string]>([
    ["Pay at the studio, no online payments.", "payments", "Pay at the studio, no online payments"],
    ["No online payments.", "payments", "No online payments"],
    ["We don't need a login system.", "features", "We don't need a login system"],
    ["No blog required.", "pages", "No blog required"],
    ["Customers should not need an account.", "features", "Customers should not need an account"],
    ["No maintenance needed after launch.", "maintenance", "No maintenance needed after launch"],
    ["Login is not required.", "features", "Login is not required"],
    ["Bhai online payment nahi chahiye.", "payments", "online payment nahi chahiye"],
    ["Photo gallery venam, online payment venda.", "payments", "online payment venda"],
  ])("%s", (request, field, quote) => {
    expect(judge(request, field, quote, quote)).toEqual({ text: quote, out: "no" });
  });

  it("keeps how they do pay beside how they don't", () => {
    expect(judge("Book classes. Pay at the studio, no online payments.", "payments", "No online payments", "no online payments")).toEqual({ text: "Pay at the studio, no online payments", out: "no" });
    expect(judge("Cash on delivery, no online payments.", "payments", "No online payments", "no online payments")).toMatchObject({ text: "no online payments" });
    expect(judge("Photo gallery, no online payments.", "payments", "No online payments", "no online payments")).toMatchObject({ text: "no online payments" });
  });

  it("keeps 'only', which rules the other ways out", () => {
    expect(judge("Only cash on delivery.", "payments", "Cash on delivery", "cash on delivery")).toEqual({ text: "Only cash on delivery", out: null });
  });
});

describe("a no never turns into a yes", () => {
  it.each<[string, FieldId, string, string]>([
    ["We don't need online payments.", "payments", "Online payments", "online payments"],
    ["We don't need online payments.", "payments", "Online payments required", "We don't need online payments"],
    ["Website for my shop. No login needed.", "features", "Login", "login"],
    ["Online payment nahi chahiye.", "payments", "Online payment", "Online payment"],
    ["Online payment venda.", "payments", "Online payment", "Online payment"],
    ["Online payment mat rakhna.", "payments", "Online payment", "Online payment"],
  ])("%s", (request, field, claim, quote) => {
    const r = judge(request, field, claim, quote);
    expect(r).toMatchObject({ out: "no" });
    expect((r as { text: string }).text).toMatch(/\b(?:no|don't|nahi|venda|mat)\b/i);
  });
  it("rejects a no that the client never said", () => {
    expect(judge("Need online payments.", "payments", "No online payments", "online payments")).toBe("unsupported");
    expect(judge("Need a login.", "features", "Login not needed", "a login")).toBe("unsupported");
  });
  it("doesn't spread a no to its neighbours", () => {
    expect(judge("Photo gallery, no blog.", "features", "Photo gallery", "Photo gallery")).toEqual({ text: "Photo gallery", out: null });
    expect(judge("Need online ordering and no blog", "features", "Online ordering", "online ordering")).toMatchObject({ out: null });
    expect(judge("No login and contact form needed.", "features", "Contact form", "contact form")).toBe("unclear:no");
    expect(judge("Photo gallery venam online payment venda", "features", "Photo gallery", "Photo gallery")).toBe("unclear:no");
  });
});

describe("a doubtful no stays unclear", () => {
  it.each<[string, FieldId, string]>([
    ["Not sure if we need online payments.", "payments", "online payments"],
    ["Maybe we won't need a login.", "features", "login"],
    ["Probably no blog for now.", "pages", "no blog"],
    ["I don't know whether we need hosting.", "hosting", "hosting"],
    ["I don't think we need a blog.", "pages", "blog"],
    ["No login if possible.", "features", "No login"],
    ["Can we do it with no login?", "features", "no login"],
  ])("%s", (request, field, quote) => {
    expect(judge(request, field, quote, quote)).toMatch(/^unclear/);
  });
  it.each<[string, FieldId, string]>([
    ["We don't have a domain.", "hosting", "don't have a domain"],
    ["We have no online booking, everyone calls us.", "features", "no online booking"],
    ["There is no way to pay online on the old site.", "payments", "no way to pay online"],
    ["Contact form is not working.", "features", "Contact form is not working"],
    ["It is hard to manage without online booking.", "features", "online booking"],
    ["No photos yet.", "content", "No photos"],
    ["No online payments except Razorpay.", "payments", "No online payments"],
  ])("isn't a refusal: %s", (request, field, quote) => {
    expect(judge(request, field, quote, quote)).toMatch(/^unclear/);
  });
});

describe("not in this version", () => {
  it.each<[string, FieldId, string, string]>([
    ["No online payments for now, maybe later.", "payments", "No online payments", "No online payments for now, maybe later"],
    ["No online payments for now, maybe later.", "payments", "No online payments for now, maybe later", "No online payments for now, maybe later"],
    ["We'll add a blog in phase two.", "pages", "a blog", "We'll add a blog in phase two"],
    ["Login is not needed at launch.", "features", "Login", "Login is not needed at launch"],
    ["Online payment nahi chahiye abhi.", "payments", "Online payment", "Online payment nahi chahiye abhi"],
  ])("keeps the timing: %s", (request, field, quote, text) => {
    expect(judge(request, field, quote, quote)).toEqual({ text, out: "later" });
  });
  it("keeps what is wanted now", () => {
    expect(judge("Photo gallery now and a blog in phase two.", "features", "Photo gallery", "Photo gallery")).toMatchObject({ out: null });
  });
});

describe("contradictions go back to the client", () => {
  it.each<[string, FieldId, string, string]>([
    ["No online payments, but customers must pay through Razorpay.", "payments", "No online payments", "customers must pay through Razorpay"],
    ["No login required, but every customer must sign in before ordering.", "features", "No login required", "every customer must sign in before ordering"],
  ])("%s", (request, field, no, yes) => {
    expect(judge(request, field, no, no)).toBe("unclear:mixed");
    expect(judge(request, field, yes, yes)).toBe("unclear:mixed");
  });
  it("knows a staff login from a customer login", () => {
    expect(judge("No login for customers, but we need an admin login.", "features", "No login for customers", "No login for customers")).toMatchObject({ out: "no" });
  });
  it("asks which one is right", async () => {
    const r = await reviewRequest("Shop website. No online payments, but customers must pay through Razorpay.", null);
    expect(r.questions.find((q) => q.field === "payments")?.text).toMatch(/^You wrote "No online payments" and "Razorpay"\. Which one is right\?$/i);
  });
});

describe("exclusions in the brief", () => {
  const item = (field: FieldId, text: string, status: Item["status"] = "confirmed"): Item => ({ id: text, field, text, status, quote: text, span: null, doubt: null, why: null, source: "model" });
  const items = [
    item("payments", "Pay at the studio, no online payments"), item("features", "Contact form, no login"), item("features", "No live chat needed"),
    item("pages", "We'll add a blog in phase two"), { ...item("pages", "Pages", "missing"), quote: null },
  ];
  const section = (f: FieldId) => buildBrief(items).find((s) => s.field === f)!;

  it("says what is left out, and never lists it as work", () => {
    expect(section("payments")).toMatchObject({ settled: true, text: "Pay at the studio, no online payments" });
    expect(section("features").text).toContain("No live chat needed (not part of the work)");
    expect(buildChecklist(items)).toEqual(["Contact form"]);
  });
  it("still asks for the pages when the client only ruled one out", () => {
    expect(section("pages")).toMatchObject({ settled: false });
    expect(section("pages").text).toContain("(not in this version)\nEverything else: to be confirmed");
    expect(planQuestions(items).map((q) => q.field)).toEqual(["pages"]);
  });
  it("follows the freelancer's edits", () => {
    expect(buildChecklist([{ ...items[2], text: "Live chat", source: "user" }])).toEqual(["Live chat"]);
    expect(buildChecklist([{ ...items[2], text: "No gallery", source: "user" }])).toEqual([]);
  });
  it("works without AI", async () => {
    const r = await reviewRequest("Website for my shop with a contact form. No online payments. Login not needed.", null);
    expect(r.items.filter((i) => leftOut(i)).map((i) => [i.status, i.text])).toEqual([["confirmed", "No online payments"], ["confirmed", "Login not needed"]]);
    expect(buildChecklist(r.items)).toEqual(["Contact form"]);
  });
});
