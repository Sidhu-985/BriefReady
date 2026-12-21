# BriefReady

Paste a client's website request. Get an editable draft brief, with the client's own words as proof for every confirmed point, and the questions to send back.

Built solo by Sidharth Sunil (team Coconut) for CodeWarriors India 2026, Agentic AI track.

## What works now

- **Grounded review.** Each point is Confirmed, Unclear or Missing. Confirmed and Unclear points show the exact quote, highlighted in the original message.
- **Editable brief and checklist.** Built by a template from confirmed points only. Everything else reads "To be confirmed". Copies as text or Markdown.
- **Client questions.** Every open decision gets one. "Ask before you quote" holds the ones that change price or date. "Optional" holds the rest, with up to 3 AI suggestions about this project ("Should bookings close when a batch is full?"). Ticked questions become one message to copy, with a preview.
- **Client replies.** Paste what the client wrote back. Each answer is matched to its question and quoted, then settles the point, stays Unclear ("maybe 20k", "you decide") or is asked again. If the reply contradicts the first message, both stay open and the client is asked which is right. A reply can be undone.
- **Scope to agree.** Built by a template from confirmed points, each with the client's words and where they came from. It reads "Draft" until every price and date decision is settled.
- **Where each point came from.** Points are marked "Found by AI", "Found by rules" or changed by you.
- **Exclusions.** "No online payments" is a confirmed decision. The brief says it's not part of the work, and it never appears as a deliverable. "Not for now" and "in phase two" are kept as not in this version.
- Vague words light up while you type, in English, and in Hinglish and Manglish typed in English letters.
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

### When the client replies

`reply.ts` makes one AI call. The AI only says which words answer which question. Code then:

1. finds those words in the reply, or drops the answer
2. uses the client's own numbering when they wrote "1. yes 2. 25k"
3. decides if the answer settles the question. A plain "yes" can't answer "which pages?", and a date or an amount has to be there. Conditions before an answer ("if it is under 30k", "depends"), doubts, deferrals and instructions aimed at an AI keep it Unclear. So does a condition anywhere in the answer ("25k if it includes hosting", "unless", "as long as", "agar", "enkil"). The follow-up then asks whether the answer is final and what it depends on
4. compares the reply with earlier points, so a new budget or a dropped feature is noticed

Without a model, numbered replies still work.

## Demo in two minutes

1. Open https://briefready-zeta-steel.vercel.app and press **Review this request**. A bakery sample is already in the box. Expect "Budget is low" and "ASAP" as Unclear, and about 5 questions ticked.
2. In **Questions**, press **Copy message**. Paste `Home and menu. 15 January. 25k. UPI please` and press **Update the brief**. Expect 4 answers settled and the blog question still open.
3. Press **Undo this reply** and paste it again with `30k but my partner has to approve` instead of `25k`. Expect the budget to stay Unclear and be asked again.
4. Open **Brief** and read the scope at the bottom.

AI results can vary between runs. If the AI is busy, the page says the review used rules only. Checked on the live site on 21 December 2026.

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
| `npx tsx --env-file=.env.local eval/reply.ts` | Scores 12 client replies. Add `--held-out` for the other 8 |
| `npx tsx eval/blind.ts` | The blind test on real briefs. Not run yet, see `eval/BLIND.md` |
| `npm run eval:scope` | Labels 40 messages as related, unsure or unrelated. Needs a key |

## Scores

32 requests, measured on 20 December 2026: 26 made up for this project (6 of them test exclusions), and 6 written by a working freelancer as typical first messages.

| | Target | Rules only | With AI |
|---|---|---|---|
| Unsupported Confirmed items | 0 | 0 of 87 | 0 of 125 |
| False downgrades (settled, but not marked Confirmed) | 10% or less | **16 of 87 (18.4%)** | 2 of 87 (2.3%) |
| Missing decisions flagged | 80% or more | 155 of 155 | 155 of 155 |
| Open decisions that change price or date, asked about | 100% | 114 of 114 | 106 of 106 |
| Things the client ruled out, kept as exclusions | | 13 of 13 | 13 of 13 |

"With AI" is one run, with no request falling back to rules. The main model hit its daily limit during the run, so some answers came from the backup model. Three changes came after it: project questions need a feature to hang on, "pay at the studio" stays with "no online payments", and questions are grouped with none dropped. The tests and the rules-only score were run again after all three. The rules-only column above is from that rerun.

5 of the 32 messages are Hinglish or Manglish typed in English letters. None uses Malayalam or Hindi script, so those aren't tested.

The tests and the rules-only score run in GitHub Actions on every push. [A passing run](https://github.com/Sidhu-985/BriefReady/actions/runs/50747639454).

**Rules only misses its false-downgrade target.** It misses unusual wording, mostly in the messages we didn't write. That is the gap the AI step fills.

**Client replies:** the pairs are in `eval/replies.ts`.

| 20 made-up request and reply pairs, with AI | Target | Result |
|---|---|---|
| Answers moved to Confirmed | 80% or more | 62 of 62 |
| Points wrongly marked Confirmed | 0 | 0 of 65 |
| Unanswered or undecided questions kept open | | 23 of 23 |
| Changes of mind caught | | 3 of 3 |

These are the final code's scores, after fixes. Eight of the 20 pairs were written and labelled after the first fixes, to check for tuning. On their first run all 25 clear answers settled, but 3 soft ones were wrongly confirmed, such as "not compulsory" and "if it is under 30k". Those are fixed, so the final scores are no longer a fresh test. The backup AI model answered these runs, and results can vary from run to run.

**Scope check:** 40 messages in English, Hinglish and Manglish, one run on each model. Both models labelled all 40 as expected: 0 of 26 possible clients were stopped, and 0 of 14 unrelated messages got through.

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

**AI-assisted evaluation (simulated):** ChatGPT was asked to play a freelance developer and critique BriefReady's result for a pottery studio request. It found that a plain "no online payments" was marked Unclear, and that the questions ignored how bookings should work. Both are fixed and covered by tests. The feedback was written by AI, not a person, and isn't counted as a user test.

**Feedback from four people:** Vishal, who has done website work for a client, tried the site and wrote back. They said some gaps had no question, specific questions should be optional, and they wanted one message to copy. The grouped questions, tick boxes, message preview and source labels came from that. Adarsh Binu, a cybersecurity analyst, tried typical client messages and said it didn't need a readme, but that the hosting question isn't necessary. It stays as an optional question that starts unticked. Adwait, a web developer, could see themselves using it, but wanted to pick questions for smaller projects, which the tick boxes cover. A student learning web development found the questions more useful than a summary. All four are real people who sent written feedback. Vishal and Adarsh agreed to be quoted in their messages, and Adwait and the student told Sidharth they agreed. These were not watched sessions. The Round 1 plan also promised to measure time to a sendable reply, how many questions each person would send and which labels they changed. None of that was measured.

Read these with care. The labels were written by the same team as the code, and the AI instructions were improved after seeing the freelancer's 6 messages, so new messages will score lower.

## Privacy

Our code doesn't store request text or write it to logs. Indian mobile numbers (with or without +91) and usual email addresses are hidden before text goes to the AI. Names, addresses, UPI IDs and numbers written with brackets are not, so leave those out. The last review is kept in the visitor's own browser. The rate limit stores a salted hash of the IP address and a count for one hour. With the AI step on, the masked message is sent to the Gemini API. On the free tier, Google may use that text to improve its products, so leave out anything confidential.

## Changes from the Round 1 plan

- The rules-only fallback now quotes dates, amounts and common features. The plan only had vague words and empty fields. The product stays useful when the model is down.
- The verifier also rejects quotes that cut a number, and quotes that don't answer the decision they're filed under. Testing showed "1.5 lakhs" could become "5 lakhs".
- Masking uses same-length characters, so no offset map is needed.
- Tailwind without shadcn/ui. The few controls needed are native elements.

## Model and limits

The default model is `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as backup when the first is busy or slow. If both fail, the review finishes with rules only and says so. Each model gets 8 seconds per call.

A review usually takes 3 model calls. The Gemini free tier allows 15 calls a minute for each model, so about 10 reviews a minute get the AI step across both models. There is also a limit of 500 calls a day for each model, or roughly 330 reviews a day in total.

## Known limits

- A reply without numbers needs the AI step. If the AI is busy, the page says so, keeps the text and asks you to try again or number the answers. Unusual ways of saying "maybe" can still slip through, so read the result before you send the scope.
- The scope isn't a contract, and questions to the client are in English only.
- "Ready to send" on the scope means the five price and date decisions are settled. Other open points are listed under "Still open".
- Any "if" in an answer keeps it Unclear, even a harmless one like "card if you need a second option". The client is asked again rather than risking a wrong Confirmed. Until 21 December, a condition after an amount ("25k if it includes hosting") was wrongly marked Confirmed. That is fixed and tested.
- The scope check needs the AI step. In rules-only mode nothing is stopped, only noted.
- Questions about a specific project need the AI step. A rules-only review asks the checklist questions.
- A clear "no" is recognised from common English, Hinglish and Manglish phrasing. Unusual phrasing stays Unclear, which asks the client.
- Contradictions are found when the same words are used, or for online payments and logins.
- Website checklist only. App and branding requests get a notice.
- Rules can't understand unusual phrasing. The AI step covers that.
- Typing an answer straight into the brief doesn't remove the matching question. Relabelling the point does.

## Planned for Round 3

The client-reply loop was planned for Round 3 and is already built.

1. **The client's language:** When a client writes in Hinglish or Manglish, the questions, follow-ups and scope can be sent in the same mix, with the client's own words kept exactly. English stays one click away.
2. **Checklists for more project types:** Apps, online stores and branding get their own decisions, questions and scope. BriefReady picks the checklist from the message, and the freelancer can change it.
3. **A page for the client's answers:** The freelancer shares a link. The client answers each question on a simple page, with no sign-in, and the answers come back through the same quote checks. No more copying replies by hand.

The blind test on real briefs (`eval/BLIND.md`) runs alongside, as evidence.

## Built with

Next.js, React, TypeScript, Tailwind CSS, LangGraph.js, Google Gen AI SDK (Gemini), Zod, Upstash Redis client, Vitest. Fonts: Bricolage Grotesque and Literata (SIL Open Font License). Started from the standard `create-next-app` template.

**AI assistance:** Claude Code generated much of the code, tests, made-up requests and this README, directed by Sidharth Sunil. All work was done inside the Round 2 window.
