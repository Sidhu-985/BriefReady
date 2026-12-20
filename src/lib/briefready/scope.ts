import { findFacts, projectHint } from "./rules";
import type { Scope } from "./types";

const NAMES_A_SITE = /\b(?:web ?sites?|sites?|web ?pages?|landing page|home ?page|portal|web ?app|domain|hosting)\b/i;

/**
 * The model labels the message in the same call that extracts points.
 * Code can only soften "unrelated" to "unsure": blocking a real client is worse than drafting a thin brief.
 * App and design requests stay open too, because they already get their own notice.
 */
export function settleScope(proposed: Scope, text: string): Scope {
  if (proposed !== "unrelated") return proposed;
  return NAMES_A_SITE.test(text) || projectHint(text) !== "website" ? "unsure" : "unrelated";
}

/** Without a model nothing is blocked. A message with no sign of a website gets the gentle note. */
export function scopeByRules(text: string): Scope {
  const signs = findFacts(text).some((f) => ["pages", "features", "payments", "hosting"].includes(f.field));
  return signs || NAMES_A_SITE.test(text) ? "related" : "unsure";
}
