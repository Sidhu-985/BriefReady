import { z } from "zod";

/** The decisions a website brief must settle. "other" holds real requirements that fit none of them. */
export const FIELD_IDS = [
  "purpose", "pages", "features", "content", "design", "payments",
  "deadline", "budget", "hosting", "maintenance", "done", "other",
] as const;

export const FieldId = z.enum(FIELD_IDS);
export type FieldId = z.infer<typeof FieldId>;

export const Status = z.enum(["confirmed", "unclear", "missing"]);
export type Status = z.infer<typeof Status>;

/** [start, end) character offsets into the original request. */
export const Span = z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]);
export type Span = z.infer<typeof Span>;

export const Item = z.object({
  id: z.string(),
  field: FieldId,
  text: z.string(),
  status: Status,
  /** Exact words from the request. Set by the verifier, never taken from the model. */
  quote: z.string().nullable(),
  span: Span.nullable(),
  /** The client said no, said maybe, or said both yes and no. Null for everything else. */
  doubt: z.enum(["no", "maybe", "mixed"]).nullable(),
  /** Why the item is unclear or missing. */
  why: z.string().nullable(),
  source: z.enum(["model", "rules", "user"]),
  /** Set when the words come from a reply, not the first message. `n` is the reply, and `span` points into it. */
  reply: z.object({
    n: z.number().int().nonnegative(),
    /** What was asked. "Yes" proves nothing without it. */
    question: z.string().nullable(),
    /** The answer rules something out. */
    out: z.boolean(),
  }).optional(),
});
export type Item = z.infer<typeof Item>;

export const Question = z.object({
  id: z.string(),
  field: FieldId,
  text: z.string(),
  /** The answer can change the price or the date. Everything else is optional. */
  blocking: z.boolean(),
  /** Goes in the message to the client. Reviews saved before this existed sent every question. */
  send: z.boolean().default(true),
});
export type Question = z.infer<typeof Question>;

export const TraceStep = z.object({
  node: z.string(),
  kind: z.enum(["ok", "warn", "info"]),
  message: z.string(),
});
export type TraceStep = z.infer<typeof TraceStep>;

/** Is this message about a website at all? */
export const Scope = z.enum(["related", "unsure", "unrelated"]);
export type Scope = z.infer<typeof Scope>;

export const Review = z.object({
  request: z.string(),
  /** "agent": the model took part. "rules": code only. */
  mode: z.enum(["agent", "rules"]),
  /** "unrelated" with no items means the review stopped there. Reviews saved before this existed count as related. */
  scope: Scope.default("related"),
  /** The client wants changes to a site that already exists. */
  update: z.boolean().default(false),
  notice: z.string().nullable(),
  items: z.array(Item),
  questions: z.array(Question),
  /** What the client wrote back, oldest first. */
  replies: z.array(z.string()).optional(),
  /** Question ids in the order they were copied, so "2. yes" finds its question. */
  sent: z.array(z.string()).optional(),
});
export type Review = z.infer<typeof Review>;

export type ReviewEvent =
  | { type: "step"; step: TraceStep }
  | { type: "result"; review: Review }
  | { type: "error"; message: string };

export const MAX_REQUEST_CHARS = 6000;
export const MIN_REQUEST_CHARS = 8;
