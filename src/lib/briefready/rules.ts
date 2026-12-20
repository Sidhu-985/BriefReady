import { DATE_PATTERN, MONEY_PATTERN } from "./checklist";
import type { FieldId, Span } from "./types";

/* ---------- Vague words ---------- */

type VagueTerm = { match: string; field: FieldId; why: string; couldMean: string[]; ask: string };

const VAGUE_TERMS: VagueTerm[] = [
  {
    match: "asap|as soon as possible|urgent(?:ly)?|quick(?:ly)?|soon|jaldi|pettennu|pettannu|immediately|fast delivery|at the earliest",
    field: "deadline", why: "No date. People mean anything from tomorrow to next month.",
    couldMean: ["Tomorrow?", "Two weeks?", "Before a festival?"],
    ask: "What exact date do you need it by?",
  },
  {
    match: "modern|trendy|latest design|stylish|new[- ]age",
    field: "design", why: "Two people will picture two different sites.",
    couldMean: ["Dark and bold?", "White and minimal?", "Lots of animation?"],
    ask: "Which websites look right to you?",
  },
  {
    match: "simple|basic|minimal(?:istic)?|normal",
    field: "design", why: "Could mean few pages, few features or a plain look.",
    couldMean: ["One page?", "Few features?", "A plain look?"],
    ask: "Do you mean fewer pages, fewer features, or a plain look?",
  },
  {
    match: "clean|nice|beautiful|attractive|good[- ]looking|cool|professional(?:[- ]looking)?|premium|classy|elegant|eye[- ]catching|accha|achha|sundar|badhiya|nalla|adipoli|awesome|best",
    field: "design", why: "A matter of taste. There's nothing here to check the design against.",
    couldMean: ["Your taste?", "Your customers' taste?", "Like a competitor's?"],
    ask: "Can you share two or three sites that have the look you want?",
  },
  {
    match: "user[- ]friendly|easy to use|smooth",
    field: "done", why: "Can't be tested as written.",
    couldMean: ["Works on a phone?", "Order in three taps?", "Big text?"],
    ask: "Who will use it most, and what must be easy for them?",
  },
  {
    match: "fast(?:er)?|high[- ]performance",
    field: "done", why: "No number to check against. It could also mean delivery time.",
    couldMean: ["Loads in 2 seconds?", "Delivered quickly?"],
    ask: "Do you mean quick to load, or quick to deliver?",
  },
  {
    match: "budget (?:is )?(?:very |bit |a bit |quite )?(?:low|less|small|tight|limited|kam)|cheap|low[- ]cost|affordable|low budget|less budget|small budget|reasonable(?: price| budget)?|budget[- ]friendly|sasta|kam budget",
    field: "budget", why: "No amount. Cheap to one person is expensive to another.",
    couldMean: ["₹5,000?", "₹25,000?", "₹1 lakh?"],
    ask: "What amount did you have in mind, even as a range?",
  },
  {
    match: "a few pages|few pages|some pages|couple of pages|multiple pages",
    field: "pages", why: "No page count and no page names.",
    couldMean: ["3 pages?", "10 pages?"],
    ask: "Which pages exactly?",
  },
  {
    match: "etc|and so on|all features|all the features|everything|full features|fully functional|usual (?:stuff|things|features|pages)|standard features|and more|basic features|sab kuch|ellam",
    field: "features", why: "An open-ended list. It can grow after the price is agreed.",
    couldMean: ["What else?", "Where does it stop?"],
    ask: "Can you list everything that must be included?",
  },
  {
    match: "like (?:amazon|flipkart|swiggy|zomato|myntra|meesho|airbnb|uber|netflix)|(?:amazon|flipkart|swiggy|zomato|myntra) (?:jaisa|jaisi|pole|type)",
    field: "features", why: "Those sites have hundreds of features built by large teams.",
    couldMean: ["The look?", "The search?", "The delivery tracking?"],
    ask: "Which parts of that site do you need?",
  },
];

const VAGUE_RE = VAGUE_TERMS.map((t) => ({ term: t, re: new RegExp(`(?<![\\p{L}\\p{N}-])(?:${t.match})(?![\\p{L}\\p{N}])`, "giu") }));

export type VagueHit = { span: Span; quote: string; field: FieldId; why: string; couldMean: string[]; ask: string };

const overlaps = (a: Span, b: Span) => a[0] < b[1] && b[0] < a[1];

/** Vague words, left to right. Longer phrases win over the words inside them. */
export function findVague(text: string): VagueHit[] {
  const hits: VagueHit[] = [];
  for (const { term, re } of VAGUE_RE) {
    for (const m of text.matchAll(re)) {
      const span: Span = [m.index, m.index + m[0].length];
      hits.push({ span, quote: m[0], field: term.field, why: term.why, couldMean: term.couldMean, ask: term.ask });
    }
  }
  hits.sort((a, b) => b.span[1] - b.span[0] - (a.span[1] - a.span[0]));
  const kept: VagueHit[] = [];
  for (const h of hits) if (!kept.some((k) => overlaps(k.span, h.span))) kept.push(h);
  return kept.sort((a, b) => a.span[0] - b.span[0]);
}

/* ---------- Plain facts that patterns can find without a model ---------- */

export type Finding = { field: FieldId; span: Span; quote: string };

const FACT_PATTERNS: { field: FieldId; re: RegExp }[] = [
  { field: "deadline", re: DATE_PATTERN },
  { field: "budget", re: MONEY_PATTERN },
  { field: "pages", re: /(?<![\d.,-])\b(?:\d+\s*(?:-|–|to)\s*)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|single)[\s-]*(?:pages?|pager)\b|\b(?:home(?: ?page)?(?:(?:, | and | & |, and )(?:about(?: us)?|contact(?: us)?|gallery|menu|services|blog|faq|products|portfolio|courses|rooms)\b)+|home ?page|landing page|about (?:us|page)(?: page)?|contact(?: us)? page|gallery page|menu page|blog(?: page)?|faq(?: page)?|services page)\b/gi },
  { field: "features", re: /\b(?:online (?:order(?:ing|s)?|booking|store|shop)|table (?:booking|reservations?)|appointment booking|booking (?:system|form)|(?:contact|enquiry|inquiry|admission|registration) form|admin (?:panel|dashboard)|whatsapp (?:button|chat|link)|(?:user |customer |student )?login|shopping cart|cart|search(?: bar)?|product (?:list(?:ing)?|catalogue|catalog)|order tracking|live chat|newsletter(?: signup)?|google maps?|map|reviews?|testimonials|email notifications?|sms (?:alerts?|notifications?)|multi-?language|photo gallery)\b/gi },
  { field: "payments", re: /\b(?:online payments?|upi(?: payments?)?|razorpay|stripe|cash on delivery|cod|card payments?|payment gateway|gpay|google pay|phonepe)\b/gi },
  { field: "content", re: /\b(?:(?:i|we)(?:'ll| will| can)? (?:have|send|provide|give|share|write)[^.!?,\n]{0,25}\b(?:photos?|images?|pics|content|texts?|logo)|(?:photos?|images?|content|texts?) (?:is|are) ready|you (?:will )?(?:write|provide|arrange)[^.!?,\n]{0,20}\b(?:photos?|images?|content|texts?))\b/gi },
  { field: "hosting", re: /\b(?:(?:have|own|bought|already have)[^.!?,\n]{0,20}\b(?:domain|hosting)(?: name)?(?: and (?:hosting|domain))?|(?:domain|hosting) (?:is )?(?:ready|booked|bought|purchased))\b/gi },
  { field: "maintenance", re: /\b(?:(?:monthly|yearly|annual) (?:maintenance|support)|\d+ (?:months?|years?) (?:of )?(?:free )?(?:maintenance|support)|(?:i|we)(?:'ll| will| can) (?:update|maintain|manage) (?:it|the site|the website)(?: ourselves| myself)?|no (?:maintenance|support))\b/gi },
  { field: "done", re: /\b(?:\d+|one|two|three) (?:rounds? of )?(?:revisions?|changes|corrections)\b/gi },
  { field: "design", re: /\b(?:(?:colou?rs? (?:is|are|should be) )?(?:red|blue|green|black|white|yellow|orange|pink|purple|gold|maroon|brown|navy)(?:(?: and |, | & )(?:red|blue|green|black|white|yellow|orange|pink|purple|gold|maroon|brown|navy))+(?: colou?rs?| theme)?)\b/gi },
  { field: "purpose", re: /\bfor (?:my|our|a|the) (?:[\p{L}'-]+ ){0,3}(?:shop|store|bakery|restaurant|cafe|café|hotel|homestay|resort|business|company|startup|school|college|clinic|hospital|gym|salon|studio|ngo|temple|church|fest|event|wedding|portfolio|brand|agency|farm|tuition(?: cent(?:re|er))?|coaching(?: cent(?:re|er))?|boutique)\b/giu },
];

/** "2 weeks" alone could be support, experience or when the photos arrive. Rules only trust it as a delivery time. */
function isDeliveryTime(text: string, [start, end]: Span): boolean {
  const quote = text.slice(start, end);
  if (!/(?:days?|weeks?|months?|din|hafte|mahine|divasam|aazhcha)$/i.test(quote)) return true;
  const sentence = (text.slice(0, start).match(/[^.!?\n]*$/)?.[0] ?? "") + quote + (text.slice(end).match(/^[^.!?\n]*/)?.[0] ?? "");
  if (/\b(?:support|maintenance|warranty|ago|old|experience|content|photos?|images?|texts?|logo)\b/i.test(sentence)) return false;
  return /^(?:in|within|under|by|before)\b/i.test(quote) || /^\s*(?:time|max|maximum|only|deadline|mein|ke andar)\b/i.test(text.slice(end));
}

/** Facts that rules alone can quote. Each one still has to pass the verifier. */
export function findFacts(text: string): Finding[] {
  const out: Finding[] = [];
  for (const { field, re } of FACT_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const span: Span = [m.index, m.index + m[0].length];
      if (field === "deadline" && !isDeliveryTime(text, span)) continue;
      if (!out.some((f) => f.field === field && overlaps(f.span, span))) out.push({ field, span, quote: m[0] });
    }
  }
  return out.sort((a, b) => a.span[0] - b.span[0]);
}

/** "How much will it cost?" asks for our price. It says nothing about the client's budget. */
export function asksPrice(quote: string): boolean {
  if (quote.search(MONEY_PATTERN) !== -1 || /\d\s*k\b/i.test(quote)) return false;
  return /\bhow much\b|\bwhat\b.*\b(?:cost|charge|price|rate)s?\b|\b(?:your|the) (?:charges?|rates?|quote|quotation)\b|\bethra\b|\bkitn[aei]\b/i.test(quote);
}

/* ---------- Project type ---------- */

/** Only the website checklist exists in Round 2, so other types get an honest notice. */
export function projectHint(text: string): "website" | "app" | "branding" {
  const t = text.toLowerCase();
  if (/\b(?:website|web ?site|site|web ?page|landing page|portal|web ?app)\b/.test(t)) return "website";
  if (/\b(?:mobile app|android|ios app|iphone app|flutter app|app)\b/.test(t)) return "app";
  if (/\b(?:logo|branding|brochure|poster|flyer|business card)\b/.test(t)) return "branding";
  return "website";
}
