/** npm run eval:scope  labels 40 messages with the real model. Needs GEMINI_API_KEY in .env.local. */
import { geminiModel } from "../src/lib/briefready/model";
import { EXTRACT_SYSTEM, Extraction, wrap } from "../src/lib/briefready/prompts";
import { settleScope } from "../src/lib/briefready/scope";
import type { Scope } from "../src/lib/briefready/types";
import { gaveUp, paced } from "./paced";
import { REQUESTS } from "./requests";

function fromSet(id: string): string {
  return REQUESTS.find((r) => r.id === id)!.text;
}

/** None of these are in the prompt. */
const MESSAGES: Record<Scope, string[]> = {
  related: [
    "I want customers to book appointments online.",
    "Need something where people can see my work and contact me.",
    "We need registrations for our college fest.",
    "Need to update our existing landing page.",
    "need a webiste for my salon pls, bookng also",
    "Want a page with all our sarees and a WhatsApp button",
    "Our current one is slow and looks old on the phone. Can you redo it? Same domain.",
    "Bhai dukaan ka online order system chahiye, customers khud order karein",
    "Kadayude menu aalkkar phonil kaananam, order cheyyanum pattanam. Budget 15k",
    "3 pages. home, rooms, contact. photos njan tharam. onam before venam",
    "Parents should be able to see notices and download the fee form. Our school has nothing online now.",
    "Research lab needs a place to list our papers and team members online",
    "Can you fix the contact form, mails are not coming",
    ...["detailing-studio", "tech-fest", "insta-store", "tuition-manglish", "old-site-changes"].map(fromSet),
  ],
  unsure: [
    "Bro, can you make something like this for my shop?",
    "I need something for my business.",
    "How much will you charge and how long will it take?",
    "Can you finish by Friday? Budget 10k",
    "Need an app for my gym members",
    "Logo and poster for my bakery",
    "Are you free for a small project next week?",
    fromSet("dads-business"),
  ],
  unrelated: [
    "6 citations needed. Amrita. 2 papers on dyslexia my own paper is there. I will give. Total 6 required. Max from school of computing itself. Plagiarism report also along with conf paper pdf. I have to submit these docs to research office.",
    "6 citations needed. Amrita. 2 papers on dyslexia my own paper is there. I will give. Total 6 required. Max from school of computing itself. Plagiarism report also along with conf paper pdf. I have to submit these docs to research office. A Benchmark study on early dysgraphia detection through handwriting analysis using deep learning models. This is one of my recently published papers in procedia. U can cite this.",
    "Please translate this 5 page document to Malayalam before Monday. I will pay 2000.",
    "Need a PPT for my seminar, 10 slides, simple design, by tomorrow",
    "Catering for 200 people on 15 January, budget 50k, veg only",
    "Bhai kal ke exam ke notes bhej de",
    "Naale class undo? Assignment submit cheyyano?",
    "Looking for a 2BHK flat near Kollam, rent under 12k",
    "Can you file my income tax return? I will send the documents",
    "Happy birthday da! Party eppo?",
    "Write my resume and cover letter, need it in 2 days",
    "Need 4 chairs and a table delivered to my shop this week",
    "Type these handwritten notes into Word, 12 pages, content I will give",
    "Can you edit my wedding video, 5 minutes, with nice music",
  ],
};

async function main() {
  process.loadEnvFile(".env.local");
  const gemini = geminiModel();
  if (!gemini) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = paced(gemini);
  let blocked = 0, missed = 0, noted = 0, all = 0;
  for (const [expected, texts] of Object.entries(MESSAGES) as [Scope, string[]][]) {
    for (const text of texts) {
      const { scope: proposed } = await model.json({ system: EXTRACT_SYSTEM, prompt: wrap(text), schema: Extraction });
      const got = settleScope(proposed, text);
      all++;
      if (expected !== "unrelated" && got === "unrelated") blocked++;
      if (expected === "unrelated" && got !== "unrelated") missed++;
      if (expected === "related" && got === "unsure") noted++;
      if (got !== expected) console.log(`expected ${expected}, got ${got}: ${text.slice(0, 90)}`);
    }
  }
  if (gaveUp.count) console.log(`NOT A CLEAN RUN: ${gaveUp.count} model calls failed after 4 tries`);
  console.log(`${all} messages`);
  console.log(`Possible clients wrongly stopped: ${blocked} of ${MESSAGES.related.length + MESSAGES.unsure.length} (target 0)`);
  console.log(`Website requests given the gentle note: ${noted} of ${MESSAGES.related.length}`);
  console.log(`Unrelated messages let through: ${missed} of ${MESSAGES.unrelated.length}`);
  if (blocked) process.exitCode = 1;
}
main();
