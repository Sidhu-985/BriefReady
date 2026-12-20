# Blind test on real briefs

Status: the kit is ready. No real briefs have been collected yet, so there are no results.

**Question:** on real client messages, does BriefReady miss fewer critical gaps, confirm fewer wrong points and get a message out faster than normal ChatGPT?

These rules were written before any brief was collected.

## What counts

- **Real brief:** the first message a client really sent about a website. Not written for this test, and not seen while building BriefReady. The six freelancer messages already in this repository don't count.
- **Critical gap missed:** a decision that could change the price or date, that the message doesn't settle, and that the answer doesn't ask about.
- **Wrongly confirmed:** a point shown as confirmed that the client didn't clearly say.
- **Time to send:** from opening the answer to having a message you would really send, including your edits.

## Steps

1. **Collect.** Ask for permission to use each message in a test. Replace names, businesses, places, phone numbers and links with neutral words. Save each as `eval/blind-data/briefs/01.txt`, `02.txt` and so on.
2. **Check.** Run `npx tsx eval/blind.ts prepare`. It flags phone numbers, emails, links and likely names, but read every brief yourself too.
3. **Freeze.** Stop changing BriefReady. If the code changes after this step, start again with new briefs.
4. **ChatGPT.** Paste each prompt from `prompts.md` into a new temporary chat. Save the full first answer as `chatgpt/01.txt`. Note the model name and plan.
5. **BriefReady.** Run `npx tsx --env-file=.env.local eval/blind.ts run`. It skips finished briefs, so it can continue the next day. Thirty briefs use about 100 AI calls.
6. **Mix.** Run `npx tsx eval/blind.ts sheet`. Each brief gets an answer A and B in random order.
7. **Rate.** Give `sheet.md` and `ratings.csv` to someone who quotes website work and didn't build BriefReady. They list the critical gaps before reading the answers, then time themselves editing each message. Half the raters should start with B, because the second answer is always quicker to edit. Don't give them `key.json`.
8. **Score.** Run `npx tsx eval/blind.ts score`. Publish the result, including anything ChatGPT does better.

## Limits

- The two answers are written in different styles, so a rater may guess which is which.
- The time measured here covers editing a text answer. It doesn't include typing a prompt, or using BriefReady's tick boxes.
- One rater is one opinion. Two raters on the same briefs would show how much they agree.

## Privacy

`eval/blind-data` is ignored by git. Only the totals are published. BriefReady and ChatGPT both send the text to an AI company, so only use messages whose owners agreed to that.
