# BriefReady

Paste a client's website request. Get an editable draft brief, with the client's own words as proof for every confirmed point, and the questions to send back.

Built solo by Sidharth Sunil (team Coconut) for CodeWarriors India 2026, Agentic AI track.

## What works now

- **Grounded review.** Each point is Confirmed, Unclear or Missing. Confirmed and Unclear points show the exact quote, highlighted in the original message.
- **Editable brief and checklist.** Built by a template from confirmed points only. Everything else reads "To be confirmed". Copies as text or Markdown.
- **Client questions.** Up to 7, with the ones that change price or date first. Copies as one message.
- Vague words light up while you type, in English, Hinglish and Manglish.
- A live trace shows each step. Without a model, a rules-only review still runs and says so.

## How it works

```
request → input guard → rules → extractor (AI) → quote verifier ──→ merge → gap auditor → question planner → brief
                                                      ↑    │
                                                      └ repair once
```

| Step | Who decides | What it does |
|---|---|---|
| Input guard | Code | Size limit, rate limit, hides phone numbers and emails with same-length masks |
| Rules | Code | Vague words, dates, amounts, common features |
| Extractor | AI | Proposes points, each with an exact quote |
| Scope check | AI, softened by code | The extractor's call also labels the message related, unsure or unrelated. Unsure adds a note. Unrelated stops after that one call and offers "Generate anyway". Code never lets a message that names a website, app or logo be stopped |
| Quote verifier | Code | The only code that can produce "Confirmed" |
| Gap auditor | AI and code | Checks 11 website decisions, or 6 when the client only wants changes to an existing site. Its quotes go through the same verifier |
| Question planner | Code, worded by AI | Code picks and orders. A rewording that adds a number, drops part of the question or changes the client's quoted words is rejected, and the original is used |
| Brief | Code | A template. No AI writes the brief |

A quote passes the verifier when it:

1. exists in the request, as whole words and whole numbers ("5 lakhs" can't be taken from "1.5 lakhs")
2. contains the key words of the claim
3. isn't vague, negated ("we don't want...") or conditional ("maybe later")
4. actually answers the decision it's filed under

Core code is in `src/lib/briefready`. Start with `verifier.ts` and `graph.ts`.

## Run it

```
npm install
cp .env.example .env.local   # add GEMINI_API_KEY; without it you get the rules-only review
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests, agent graph tests with a fake model, and the labelled set |
| `npm run eval` | Scores 26 labelled requests, rules only |
| `npm run eval -- --ai` | Same set through the full agent graph. Needs a key |
| `npm run eval:scope` | Labels 40 messages as related, unsure or unrelated. Needs a key |

## Scores

26 requests, measured on 20 December 2026: 20 made up for this project, and 6 written by a working freelancer as typical first messages.

| | Target | Rules only | With AI |
|---|---|---|---|
| Unsupported Confirmed items | 0 | 0 of 66 | 0 of 92 |
| False downgrades (settled, but not marked Confirmed) | 10% or less | **14.7%** | 2.9% |
| Missing decisions flagged | 80% or more | 100% | 98.4% |
| Open decisions that change price or date, asked about | 100% | 100% | 100% |

"With AI" is one run of the default model, with no request falling back to rules.

**Rules only misses its false-downgrade target.** It was 0% on our own 20 requests, and every miss comes from the 6 we didn't write. That is the gap the AI step fills.

**Scope check:** 40 messages in English, Hinglish and Manglish. Both models labelled all 40 as expected: 0 of 26 possible clients were stopped, and 0 of 14 unrelated messages got through.

Read these with care. The labels were written by the same team as the code, and the AI instructions were improved after seeing the freelancer's 6 messages, so new messages will score lower.

## Privacy

No request text is stored or logged on the server. The last review is kept in the visitor's own browser. The rate limit stores a salted hash of the IP address and a count for one hour. With the AI step on, the masked message is sent to the Gemini API. On the free tier, Google may use that text to improve its products, so leave out anything confidential.

## Changes from the Round 1 plan

- The rules-only fallback now quotes dates, amounts and common features. The plan only had vague words and empty fields. The product stays useful when the model is down.
- The verifier also rejects quotes that cut a number, and quotes that don't answer the decision they're filed under. Testing showed "1.5 lakhs" could become "5 lakhs".
- Masking uses same-length characters, so no offset map is needed.
- Tailwind without shadcn/ui. The few controls needed are native elements.

## Model and limits

The default model is `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as backup when the first is busy or slow. If both fail, the review finishes with rules only and says so. Each model gets 8 seconds per call.

A review usually takes 3 model calls. The Gemini free tier allows 15 calls a minute for each model, so about 10 reviews a minute get the AI step across both models.

## Known limits

- The scope check needs the AI step. In rules-only mode nothing is stopped, only noted.
- Website checklist only. App and branding requests get a notice.
- Rules can't understand unusual phrasing. The AI step covers that.
- Typing an answer straight into the brief doesn't remove the matching question. Relabelling the point does.

## Planned for Round 3

1. **Client-reply loop:** paste the client's answers and points move to Confirmed with new verified quotes.
2. **Measured reliability:** 30+ labelled requests including real anonymised ones, with published agent-mode scores.
3. **More project types:** app, e-commerce and branding checklists.

## Built with

Next.js, React, TypeScript, Tailwind CSS, LangGraph.js, Google Gen AI SDK (Gemini), Zod, Upstash Redis client, Vitest. Fonts: Bricolage Grotesque and Literata (SIL Open Font License). Started from the standard `create-next-app` template.

**AI assistance:** Claude Code generated much of the code, tests, made-up requests and this README, directed by Sidharth Sunil. All work was done inside the Round 2 window.
