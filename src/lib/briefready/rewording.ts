/**
 * The model may make a question friendlier, but it may not change what is asked.
 * Each rule reads: if the original question asks this, the new wording must too.
 * A rejected rewording costs nothing, because the original is already usable.
 */
const MUST_KEEP: { asks: RegExp; keep: RegExp[] }[] = [
  { asks: /which pages/i, keep: [/\bpages?\b/i] },
  { asks: /how many in total/i, keep: [/\bhow many\b|\bnumber of\b/i] },
  { asks: /able to do on the site/i, keep: [/\bable to\b|\bactions?\b|\bfeatures?\b|\bdo on\b/i] },
  { asks: /\bdate\b/i, keep: [/\bdate\b|\bwhen\b/i] },
  { asks: /tied to that date/i, keep: [/\btied\b|\breason\b|\bevent\b|\boccasion\b/i] },
  { asks: /\bbudget\b.*\?|\bamount\b.*\?/i, keep: [/\bbudget\b|\bamount\b|\bspend\b/i] },
  { asks: /as a range/i, keep: [/\brange\b|\brough(?:ly)?\b|\bapproximate(?:ly)?\b|\bestimated?\b/i] },
  { asks: /able to pay/i, keep: [/\bpay(?:ments?)?\b/i] },
  { asks: /if yes, which methods/i, keep: [/\bif (?:so|yes)\b/i, /\bmethods?\b|\bupi\b/i] },
  { asks: /who will provide the new/i, keep: [/\bwho\b|\byou\b/i, /\btext\b|\bdetails\b/i] },
  { asks: /who has access/i, keep: [/\baccess\b/i] },
  { asks: /most you can spend/i, keep: [/\bmost\b|\bmaximum\b|\blimit\b|\broom\b|\bflexib/i] },
  { asks: /how this should work/i, keep: [/\bhow\b|\bmore about\b|\bdetails?\b/i] },
  { asks: /who will provide the text/i, keep: [/\bwho\b|\byou\b/i, /\btext\b/i, /\bphotos?\b/i, /\blogo\b/i] },
  { asks: /by when/i, keep: [/\bwhen\b|\bdate\b/i] },
  { asks: /site achieve/i, keep: [/\bgoal\b|\bachieve\b|\bpurpose\b/i] },
  { asks: /work is finished/i, keep: [/\bfinish(?:ed)?\b|\bcompleted?\b|\bdone\b|\bapprov(?:e|al)\b/i] },
  { asks: /rounds of changes/i, keep: [/\bhow many\b/i, /\brounds?\b|\brevisions?\b/i] },
  { asks: /websites you like/i, keep: [/\b(?:web)?sites?\b/i] },
  { asks: /brand colours/i, keep: [/\bcolou?rs?\b/i, /\blogos?\b/i] },
  { asks: /domain name and hosting/i, keep: [/\bdomain\b/i, /\bhosting\b/i] },
  { asks: /update the site/i, keep: [/\bupdat(?:e|es|ing)\b/i, /\bsupport\b/i] },
  { asks: /part of the project now/i, keep: [/\bnow\b|\bthis (?:project|version)\b|\bfirst version\b/i] },
  { asks: /which one is right|needed or not/i, keep: [/\bwhich\b|\bright\b|\bcorrect\b|\bor\b/i] },
  { asks: /you don't need|leave that out/i, keep: [/\bnot\b|n't\b|\bwithout\b|\bexclude\b|\bleav(?:e|ing) (?:(?:it|that|this) )?out\b/i] },
];

const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

export function isSafeRewording(text: string, original: string, request: string): boolean {
  if (text.length > 300 || !text.includes("?")) return false;
  // No numbers that neither the client nor the original question used.
  const known = `${original} ${request}`;
  if (!(text.match(/\d+/g) ?? []).every((n) => known.includes(n))) return false;
  // The client's own quoted words stay.
  const quotes = [...plain(original).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!quotes.every((q) => plain(text).includes(q))) return false;
  return MUST_KEEP.every(({ asks, keep }) => !asks.test(original) || keep.every((k) => k.test(text)));
}
