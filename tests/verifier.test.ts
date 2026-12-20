import { describe, expect, it } from "vitest";
import { maskContacts } from "../src/lib/briefready/mask";
import { findFacts, findVague } from "../src/lib/briefready/rules";
import { locateAll, verify } from "../src/lib/briefready/verifier";

const REQ = "Need a modern website for my bakery. Need online ordering,\n  and 5 pages. I don't want a blog. Maybe reviews later. Budget is Rs 20,000.";
const status = (field: Parameters<typeof verify>[1]["field"], text: string, quote: string, req = REQ) => {
  const v = verify(req, { field, text, quote });
  return v.ok ? v.status : v.reason;
};

describe("check 1: the quote exists", () => {
  it("ignores case and spacing, and returns offsets into the original", () => {
    const [span] = locateAll(REQ, "online ORDERING, and 5 pages");
    expect(REQ.slice(...span)).toBe("online ordering,\n  and 5 pages");
  });
  it("rejects invented and part-word quotes", () => {
    expect(status("features", "Table booking", "table booking")).toBe("not-found");
    expect(locateAll("start now", "art")).toEqual([]);
  });
  it("treats curly and straight quotes as the same", () => {
    expect(locateAll("I don\u2019t want it", "don't want")).toHaveLength(1);
  });
});

describe("check 2: the quote supports the claim", () => {
  it("accepts the client's own words and small synonyms", () => {
    expect(status("features", "Online orders", "online ordering")).toBe("confirmed");
    expect(status("pages", "Five pages", "5 pages")).toBe("confirmed");
    expect(status("budget", "Budget: Rs 20000", "Budget is Rs 20,000")).toBe("confirmed");
  });
  it("rejects a real quote borrowed for an invented claim", () => {
    expect(status("pages", "5-page e-commerce site", "website for my bakery")).toBe("unsupported");
    expect(status("features", "Online ordering with home delivery", "online ordering")).toBe("unsupported");
    expect(status("pages", "6 pages", "5 pages")).toBe("unsupported");
  });
  it("won't let a quote settle a decision it doesn't answer", () => {
    expect(status("payments", "Online ordering", "online ordering")).toBe("unclear");
  });
});

describe("status rules", () => {
  it("never confirms vague words", () => {
    expect(status("design", "Modern website", "modern website")).toBe("unclear");
  });
  it("sees a negation the quote left out", () => {
    expect(verify(REQ, { field: "features", text: "Blog", quote: "a blog" })).toMatchObject({ status: "confirmed", text: "don't want a blog" });
    expect(status("features", "Reviews", "reviews")).toBe("unclear");
  });
  it("keeps a negation to its own part of the sentence", () => {
    expect(status("payments", "Cash on delivery", "cash on delivery", "No online payments, just cash on delivery.")).toBe("confirmed");
    expect(status("features", "Online ordering", "online ordering", "Need online ordering and no blog")).toBe("confirmed");
  });
  it("sees Hinglish and Manglish negation after the quote", () => {
    for (const no of ["Online payment nahi chahiye", "Online payment venda"]) {
      expect(verify(no, { field: "payments", text: "Online payment", quote: "online payment" })).toMatchObject({ status: "confirmed", text: no });
    }
  });
  it("doesn't mistake 'don't forget' or 'not more than' for a no", () => {
    expect(status("features", "Online ordering", "online ordering", "Don't forget online ordering!")).toBe("confirmed");
    expect(status("budget", "Not more than 20k", "not more than 20k", "Budget is not more than 20k.")).toBe("confirmed");
  });
  it("won't cut a number out of a bigger one", () => {
    expect(status("budget", "5 lakhs", "5 lakhs", "Budget 1.5 lakhs")).toBe("not-found");
    expect(status("budget", "Budget 30", "Budget 30", "Budget 30-35k")).toBe("not-found");
    expect(status("pages", "12 pages", "12 pages", "10-12 pages")).toBe("not-found");
    expect(status("budget", "Rs 20", "Rs 20", "Rs 20,000")).toBe("not-found");
    expect(status("budget", "Budget 1.5 lakhs", "Budget 1.5 lakhs", "Budget 1.5 lakhs")).toBe("confirmed");
  });
  it("treats a contradiction as unclear", () => {
    expect(status("features", "Online ordering", "online ordering", "We need online ordering. Actually we don't need online ordering.")).toBe("unclear");
  });
});

describe("rules", () => {
  it("finds vague words without matching inside other words", () => {
    expect(findVague("A modern site, ASAP").map((v) => v.quote)).toEqual(["modern", "ASAP"]);
    expect(findVague("Breakfast soonish")).toEqual([]);
  });
  it("keeps whole amounts and ranges", () => {
    const budget = (t: string) => findFacts(t).filter((f) => f.field === "budget").map((f) => f.quote);
    expect(budget("Budget 1.5 lakhs. Done")).toEqual(["Budget 1.5 lakhs"]);
    expect(budget("Budget 30-35k")).toEqual(["Budget 30-35k"]);
    expect(budget("Budget is not more than 20k.")).toEqual(["Budget is not more than 20k"]);
    expect(budget("between Rs 20,000 to 25,000")).toEqual(["Rs 20,000 to 25,000"]);
    expect(budget("budget for 3 pages")).toEqual([]);
  });
  it("only takes a duration as the deadline when it is one", () => {
    const due = (t: string) => findFacts(t).filter((f) => f.field === "deadline").map((f) => f.quote);
    expect(due("Finish it in 2 weeks")).toEqual(["in 2 weeks"]);
    expect(due("6 months support needed")).toEqual([]);
    expect(due("We can send the photos in two weeks")).toEqual([]);
  });
  it("prefers the longer phrase", () => {
    expect(findVague("low budget please").map((v) => v.quote)).toEqual(["low budget"]);
  });
  it("finds dates and amounts but not bare numbers", () => {
    const f = findFacts("Live before 15 January 2027, budget Rs 25,000, we have 300 students");
    expect(f.map((x) => [x.field, x.quote])).toEqual([["deadline", "15 January 2027"], ["budget", "budget Rs 25,000"]]);
  });
});

describe("masking", () => {
  it("hides contacts and keeps every offset", () => {
    const text = "Call 98470 12345 or a.b@example.com about the menu page, Rs 25,000";
    const { masked, count } = maskContacts(text);
    expect(count).toBe(2);
    expect(masked).toHaveLength(text.length);
    expect(masked).not.toMatch(/98470|example/);
    expect(masked.indexOf("menu page")).toBe(text.indexOf("menu page"));
    expect(masked).toContain("25,000");
  });
});
