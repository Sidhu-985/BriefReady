# BriefReady

Paste a client's website request. Get an editable draft brief, with the client's own words as proof for every confirmed point, and the questions to send back.

Built solo by Sidharth Sunil (team Coconut) for CodeWarriors India 2026, Agentic AI track.

## What works now

- **Grounded review.** Each point is Confirmed, Unclear or Missing. Confirmed and Unclear points show the exact quote, highlighted in the original message.
- **Editable brief and checklist.** Built by a template from confirmed points only. Everything else reads "To be confirmed". Copies as text or Markdown.
- **Client questions.** Every open decision gets one. "Ask before you quote" holds the ones that change price or date. "Optional" holds the rest, with up to 3 AI suggestions about this project ("Should bookings close when a batch is full?"). Ticked questions become one message to copy, with a preview.
- **Where each point came from.** Points are marked "Found by AI", "Found by rules" or changed by you.
- **Exclusions.** "No online payments" is a confirmed decision. The brief says it's not part of the work, and it never appears as a deliverable. "Not for now" and "in phase two" are kept as not in this version.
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
| Question planner | Code and AI | Code picks and orders the checklist questions. In the same call that rewords them, the AI suggests questions about this project. Code drops any that isn't tied to the client's words, repeats a known fact or another question, adds a number, or brings up something ruled out. A rewording that adds a number, drops part of the question or changes the client's quoted words is rejected, and the original is used |
| Brief | Code | A template. No AI writes the brief |

A quote passes the verifier when it:

1. exists in the request, as whole words and whole numbers ("5 lakhs" can't be taken from "1.5 lakhs")
2. contains the key words of the claim
3. means the same thing as the claim. A "no" can only confirm an exclusion, shown in the client's own words, and never the feature itself. Vague words, doubt ("not sure if we need...") and contradictions ("no online payments, but pay through Razorpay") stay Unclear
4. actually answers the decision it's filed under

Core code is in `src/lib/briefready`. Start with `verifier.ts`, `stance.ts` (yes, no, not now or undecided) and `graph.ts`.

## Run it

```
npm install
cp .env.example .env.local   # add GEMINI_API_KEY; without it you get the rules-only review
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests, agent graph tests with a fake model, and the labelled set |
| `npm run eval` | Scores 32 labelled requests, rules only |
| `npm run eval -- --ai` | Same set through the full agent graph. Needs a key |
| `npm run eval:scope` | Labels 40 messages as related, unsure or unrelated. Needs a key |

## Scores

32 requests, measured on 20 December 2026: 26 made up for this project (6 of them test exclusions), and 6 written by a working freelancer as typical first messages.

| | Target | Rules only | With AI |
|---|---|---|---|
| Unsupported Confirmed items | 0 | 0 of 87 | 0 of 125 |
| False downgrades (settled, but not marked Confirmed) | 10% or less | **18.4%** | 2.3% |
| Missing decisions flagged | 80% or more | 100% | 100% |
| Open decisions that change price or date, asked about | 100% | 100% | 100% |
| Things the client ruled out, kept as exclusions | | 13 of 13 | 13 of 13 |

"With AI" is one run, with no request falling back to rules. The main model hit its daily limit during the run, so some answers came from the backup model. Three changes came after it: project questions need a feature to hang on, "pay at the studio" stays with "no online payments", and questions are grouped with none dropped. The tests and the rules-only score were run again after all three.

**Rules only misses its false-downgrade target.** It misses unusual wording, mostly in the messages we didn't write. That is the gap the AI step fills.

**Scope check:** 40 messages in English, Hinglish and Manglish. Both models labelled all 40 as expected: 0 of 26 possible clients were stopped, and 0 of 14 unrelated messages got through.

**Comparison with ChatGPT:** Five of the freelancer's messages went once through the live site and once through ChatGPT. ChatGPT was given BriefReady's own 11-point checklist and quote rules. The scoring rules were written before its answers were seen, and the same code scored both.

| | BriefReady | ChatGPT with a careful prompt |
|---|---|---|
| Points wrongly marked Confirmed | 0 of 18 | 0 of 13 |
| Clear decisions marked Confirmed | 11 of 11 | 11 of 11 |
| Missing decisions flagged | 32 of 32 | 32 of 32 |
| Open price or date decisions asked about | All | All |
| Pointless questions | 0 | 3 |
| Questions in the message before any editing | 15, with 30 more to tick | 50 |

With a prompt this careful, ChatGPT labels just as well. BriefReady needs no prompt, checks every quote in code, and starts with a shorter message. ChatGPT did one thing better: it answered the Manglish message in Manglish, while BriefReady's questions are in English.

This comparison favours BriefReady, which was improved after seeing these messages, with labels set during the build. It is five messages and one run each, and ChatGPT's model version wasn't recorded. The rules, prompts and answers are in `eval/chatgpt`. Run `npm run eval:compare` to score them again without any AI calls.

**AI-assisted evaluation:** ChatGPT, acting as a freelance developer, tried the live site with a pottery studio request. It found that a plain "no online payments" was marked Unclear, and that the questions ignored how bookings should work. Both are fixed and covered by tests. This was not a test with a real user.

**Feedback from four people:** Vishal, who has done website work for a client, tried the site and wrote back. They said some gaps had no question, specific questions should be optional, and they wanted one message to copy. The grouped questions, tick boxes, message preview and source labels came from that. Adarsh Binu, a cybersecurity analyst, tried typical client messages and said it didn't need a readme, but that the hosting question isn't necessary. It stays as an optional question that starts unticked. Adwait, a web developer, could see themselves using it, but wanted to pick questions for smaller projects, which the tick boxes cover. A student learning web development found the questions more useful than a summary. All four sent written feedback. These were not watched sessions.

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

A review usually takes 3 model calls. The Gemini free tier allows 15 calls a minute for each model, so about 10 reviews a minute get the AI step across both models. There is also a limit of 500 calls a day for each model, or roughly 330 reviews a day in total.

## Known limits

- The scope check needs the AI step. In rules-only mode nothing is stopped, only noted.
- Questions about a specific project need the AI step. A rules-only review asks the checklist questions.
- A clear "no" is recognised from common English, Hinglish and Manglish phrasing. Unusual phrasing stays Unclear, which asks the client.
- Contradictions are found when the same words are used, or for online payments and logins.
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
