import type { FieldId } from "./types";

export type Decision = {
  id: FieldId;
  label: string;
  /** What "settled" means. Shown to the model and used as the reason for Missing. */
  settledWhen: string;
  missing: string;
  /** Blocking: the answer changes the price or the deadline. */
  blocking: boolean;
  question: string;
  /**
   * Words a quote must contain before it can settle this decision.
   * Stops a real quote from being filed under a decision it does not answer.
   */
  evidence?: RegExp;
};

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DAY = "mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const FESTIVAL = "diwali|deepavali|onam|vishu|eid|ramzan|christmas|xmas|new year|pongal|holi|durga puja|navratri|ganesh chaturthi";
const NUM = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch";

/** A date, a duration or a named day. */
export const DATE_PATTERN = new RegExp(
  [
    `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTH})\\b(?:,?\\s+\\d{4})?`,
    `\\b(?:${MONTH})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?`,
    `\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b`,
    `\\b(?:(?:in|within|under)\\s+)?(?:${NUM})\\s*(?:-|to)?\\s*(?:\\d+\\s*)?(?:days?|weeks?|months?|din|hafte|mahine|divasam|aazhcha)\\b`,
    `\\b(?:by|before|on|until|till)\\s+(?:next\\s+|this\\s+)?(?:${DAY}|${FESTIVAL})\\b`,
    `\\b(?:${DAY}|${FESTIVAL})\\s+(?:se pehle|tak|ke pehle|munp)\\b`,
    `\\b(?:by|before)\\s+(?:the\\s+)?(?:end of\\s+)?(?:next|this)\\s+(?:week|month|year)\\b`,
    `\\b(?:by\\s+)?(?:tomorrow|tonight|kal tak)\\b`,
    `\\b(?:by|before|in)\\s+(?:${MONTH})\\b`,
  ].join("|"),
  "gi",
);

const AMOUNT = "\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?";
const UNIT = "(?:k|lakhs?|lacs?|thousand|hazaar|crores?)";
/** One amount or a whole range: "1.5 lakhs", "30-35k", "Rs 20,000 to 25,000". */
const RANGE = `${AMOUNT}\\s*${UNIT}?(?:\\s*(?:-|–|to)\\s*(?:₹|rs\\.?)?\\s*${AMOUNT})?`;

/** An amount of money. A bare number is never money. */
export const MONEY_PATTERN = new RegExp(
  [
    `(?:₹|\\brs\\.?|\\binr|\\$|\\busd|€|£)\\s*${RANGE}(?:\\s*${UNIT}\\b)?`,
    `(?<![\\d.,-])${RANGE}\\s*(?:lakhs?|lacs?|thousand|hazaar|crores?|rupees|rs|inr|usd|dollars)\\b`,
    `\\bbudget\\b[^.!?\\n\\d]{0,25}(?:${RANGE}\\s*${UNIT}\\b|\\d[\\d,]{2,}\\d\\b(?:\\s*(?:-|–|to)\\s*\\d[\\d,]{2,}\\d\\b)?)`,
    `(?<![\\d.,-])${RANGE}\\s*k\\b(?=[^.!?\\n]{0,15}budget)`,
  ].join("|"),
  "gi",
);

const once = (re: RegExp) => new RegExp(re.source, "i");

export const WEBSITE_CHECKLIST: Decision[] = [
  {
    id: "pages", label: "Pages", blocking: true,
    settledWhen: "The request names the pages or says how many there are.",
    missing: "The request doesn't say which pages are needed or how many.",
    question: "Which pages do you need (for example Home, About, Contact), and roughly how many in total?",
    evidence: /\bpages?\b|\bpager?\b|\bsections?\b|\bhome\b|\babout\b|\bcontact\b|\bgallery\b|\bmenu\b|\bblog\b|\bservices\b|\bfaq\b|\blanding\b|\bportfolio\b/i,
  },
  {
    id: "features", label: "Key features", blocking: true,
    settledWhen: "The request names something the site must do.",
    missing: "The request doesn't say what visitors must be able to do.",
    question: "What must visitors be able to do on the site (for example order, book, or send an enquiry)?",
  },
  {
    id: "deadline", label: "Deadline", blocking: true,
    settledWhen: "The request gives a date, a named day or a time period.",
    missing: "No date or time period is given.",
    question: "What date do you need this live, and is anything tied to that date?",
    evidence: once(DATE_PATTERN),
  },
  {
    id: "budget", label: "Budget", blocking: true,
    settledWhen: "The request gives an amount of money.",
    missing: "No amount is given.",
    question: "What budget have you set aside for this, even as a range?",
    evidence: new RegExp(`${MONEY_PATTERN.source}|\\d\\s*k\\b`, "i"),
  },
  {
    id: "payments", label: "Payments", blocking: true,
    settledWhen: "The request says whether and how customers pay on the site.",
    missing: "The request doesn't say whether customers pay on the site.",
    question: "Should customers be able to pay on the site? If yes, which methods (UPI, card, cash on delivery)?",
    evidence: /\bpay(?:ments?|ing)?\b|\bupi\b|\bgpay\b|\bcards?\b|\bcash\b|\bcod\b|\brazorpay\b|\bstripe\b|\bcheckout\b|\bpaisa\b/i,
  },
  {
    id: "content", label: "Content owner", blocking: false,
    settledWhen: "The request says who supplies the text and photos.",
    missing: "The request doesn't say who provides the text and photos.",
    question: "Who will provide the text, photos and logo, and by when?",
    evidence: /\bcontent\b|\bphotos?\b|\bimages?\b|\bpics?\b|\bpictures?\b|\btexts?\b|\blogo\b|\bcopy\b|\bwrite[- ]?ups?\b|\bvideos?\b|\bdescriptions?\b/i,
  },
  {
    id: "purpose", label: "Purpose", blocking: false,
    settledWhen: "The request says who or what the site is for.",
    missing: "The request doesn't say what the site is for.",
    question: "What should the site achieve for you: more orders, more enquiries, or something else?",
  },
  {
    id: "done", label: "Definition of done", blocking: false,
    settledWhen: "The request says how both sides will agree the work is finished.",
    missing: "Nothing says when both sides will call the work finished.",
    question: "How will we agree the work is finished, and how many rounds of changes should I plan for?",
    evidence: /\bdone\b|\bfinish(?:ed)?\b|\bcomplete[d]?\b|\brevisions?\b|\brounds?\b|\bapprov(?:e|al|ed)\b|\bsign[- ]?off\b|\bhandover\b|\baccept(?:ed|ance)?\b|\blive\b/i,
  },
  {
    id: "design", label: "Design references", blocking: false,
    settledWhen: "The request names a site, colour, logo or style to follow that two people would picture the same way.",
    missing: "No example sites, colours or brand material are mentioned.",
    question: "Can you share two or three websites you like, and any brand colours or logo?",
  },
  {
    id: "hosting", label: "Domain and hosting", blocking: false,
    settledWhen: "The request says who owns or pays for the domain or hosting.",
    missing: "The request doesn't mention a domain or hosting.",
    question: "Do you already own a domain name and hosting, or should I set them up?",
    evidence: /\bdomains?\b|\bhost(?:ing|ed)?\b|\bserver\b|\bgodaddy\b|\bhostinger\b|\bvercel\b|\bwordpress\b|\.(?:com|in|org|net)\b/i,
  },
  {
    id: "maintenance", label: "After launch", blocking: false,
    settledWhen: "The request says who updates or supports the site after launch.",
    missing: "The request doesn't say who looks after the site once it's live.",
    question: "After launch, who will update the site: you, or should I quote for support?",
    evidence: /\bmaint(?:ain|enance)\b|\bupdat(?:e|es|ing)\b|\bsupport\b|\bafter launch\b|\bamc\b|\bmanage\b|\bedit\b|\badmin\b/i,
  },
];

/** Decisions that are already settled when the client only wants changes to a site that exists. */
const SETTLED_BY_OLD_SITE: FieldId[] = ["purpose", "pages", "payments", "design", "maintenance"];

const FOR_CHANGES: Partial<Record<FieldId, Pick<Decision, "missing" | "question">>> = {
  content: {
    missing: "The request doesn't say who provides the new text and photos.",
    question: "Who will provide the new text, photos and details, and by when?",
  },
  hosting: {
    missing: "The request doesn't say who has access to the site.",
    question: "Who has access to the site, hosting and domain, and can you share it with me?",
  },
};

export function checklistFor(update: boolean): Decision[] {
  if (!update) return WEBSITE_CHECKLIST;
  return WEBSITE_CHECKLIST.filter((d) => !SETTLED_BY_OLD_SITE.includes(d.id)).map((d) => ({ ...d, ...FOR_CHANGES[d.id] }));
}

export const OTHER_LABEL = "Other requirements";

export function decision(id: FieldId): Decision | undefined {
  return WEBSITE_CHECKLIST.find((d) => d.id === id);
}

export function fieldLabel(id: FieldId): string {
  return decision(id)?.label ?? OTHER_LABEL;
}
