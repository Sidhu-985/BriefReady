import { z } from "zod";
import { Review, TraceStep } from "./briefready/types";

const STORE = "briefready:last";
/** What the user typed over the generated brief. */
const Edits = z.object({
  title: z.string(),
  sections: z.record(z.string(), z.string()),
  checklist: z.array(z.string()).nullable(),
  ticked: z.array(z.string()),
});
export type Edits = z.infer<typeof Edits>;
const Saved = z.object({ review: Review, trace: z.array(TraceStep), edits: Edits.optional() });
export type Saved = z.infer<typeof Saved>;

const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readSaved(): string | null {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}

/** The last review is kept in this browser only. Null deletes it. */
export function writeSaved(value: Saved | null) {
  try {
    if (value) localStorage.setItem(STORE, JSON.stringify(value));
    else localStorage.removeItem(STORE);
  } catch {
    // Private mode or full storage: the page still works, it just won't remember.
  }
  listeners.forEach((l) => l());
}

export function parseSaved(raw: string | null): Saved | null {
  if (!raw) return null;
  try {
    const result = Saved.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
