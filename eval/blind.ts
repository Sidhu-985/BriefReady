/**
 * Blind test on real, anonymised briefs. Rules: eval/BLIND.md. Real briefs stay in eval/blind-data, which git ignores.
 *   prepare  checks the briefs for private details and writes the ChatGPT prompts
 *   run      reviews every brief with BriefReady
 *   sheet    mixes the two answers as A and B, and writes the rating sheet
 *   score    reads the filled sheet and reveals which was which
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash, randomInt } from "node:crypto";
import { join } from "node:path";
import { fieldLabel } from "../src/lib/briefready/checklist";
import { questionsToMessage } from "../src/lib/briefready/compose";
import { reviewRequest } from "../src/lib/briefready/graph";
import { maskContacts } from "../src/lib/briefready/mask";
import { geminiModel } from "../src/lib/briefready/model";
import { Review } from "../src/lib/briefready/types";
import { gaveUp, paced } from "./paced";

const DIR = process.env.BLIND_DIR ?? "eval/blind-data";
const at = (...p: string[]) => join(DIR, ...p);
const read = (...p: string[]) => readFileSync(at(...p), "utf8").replace(/\r\n/g, "\n").trim();
const COLUMNS = ["brief", "answer", "critical_missed", "wrongly_confirmed", "seconds_to_send", "would_send_yes_no"];

function briefs() {
  if (!existsSync(at("briefs"))) throw new Error(`Put one brief per file in ${at("briefs")}, such as 01.txt`);
  return readdirSync(at("briefs")).filter((f) => f.endsWith(".txt")).sort().map((f) => ({ id: f.replace(/\.txt$/, ""), text: read("briefs", f) }));
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** What most people would really type. No checklist and no format, because a normal user has neither. */
const PROMPT = (text: string) =>
  `I'm a freelance web developer. A client sent me this message. Tell me what is confirmed, what is unclear and what is missing, then write the message I should send back before I quote a price.\n\n"""\n${text}\n"""`;

function prepare() {
  const all = briefs();
  const problems: string[] = [];
  for (const b of all) {
    if (maskContacts(b.text).count) problems.push(`${b.id}: phone number or email`);
    if (/https?:\/\/|www\.|\binstagram\.com|@\w{3,}/i.test(b.text)) problems.push(`${b.id}: link or handle`);
    // Names can't be found reliably by code, so point at the usual places and let a person decide.
    const name = b.text.match(/\b(?:i am|i'm|this is|my name is|regards,?|thanks,?)\s+\p{Lu}\p{L}+/u)?.[0];
    if (name) problems.push(`${b.id}: possible name, "${name}"`);
    if (b.text.length < 30) problems.push(`${b.id}: too short to judge`);
  }
  mkdirSync(at("chatgpt"), { recursive: true });
  writeFileSync(at("prompts.md"), "# One new ChatGPT chat for each brief\n\nSave each full answer as chatgpt/<brief>.txt\n\n" + all.map((b) => `## ${b.id}\n\n~~~text\n${PROMPT(b.text)}\n~~~\n`).join("\n"));
  console.log(`${all.length} briefs. Prompts are in ${at("prompts.md")}`);
  if (problems.length) console.log(`\nRemove private details first:\n  ${problems.join("\n  ")}`);
  if (all.length < 30) console.log(`\n${30 - all.length} more needed to reach 30.`);
}

async function run() {
  const inner = geminiModel();
  if (!inner) throw new Error("Set GEMINI_API_KEY");
  const model = paced(inner);
  mkdirSync(at("briefready"), { recursive: true });
  for (const b of briefs()) {
    const file = `${b.id}.json`;
    if (existsSync(at("briefready", file))) continue;
    const failed = gaveUp.count;
    const review = await reviewRequest(b.text, model);
    // A rules-only answer would test Gemini's limits, not the product.
    if (gaveUp.count > failed || review.mode !== "agent") {
      console.log(`${b.id}: the AI didn't answer. Run this again later`);
      continue;
    }
    writeFileSync(at("briefready", file), JSON.stringify({ hash: hash(b.text), review }, null, 2));
    console.log(`${b.id}: done`);
  }
}

function asPlainText(r: Review): string {
  const list = (s: string, title: string) => `${title}\n${r.items.filter((i) => i.status === s).map((i) => `- ${fieldLabel(i.field)}${i.quote ? `: ${i.text} ("${i.quote}")` : ""}`).join("\n") || "- Nothing"}`;
  return [list("confirmed", "Confirmed"), list("unclear", "Unclear"), list("missing", "Missing"), `Message to the client\n${questionsToMessage(r.questions.filter((q) => q.send))}`].join("\n\n");
}
const plain = (s: string) => s.replace(/^#+\s*/gm, "").replace(/\*\*|__/g, "").replace(/^\s*[*•]\s+/gm, "- ");

function sheet() {
  if (existsSync(at("key.json"))) throw new Error("A sheet already exists. Delete key.json and ratings.csv to start over, before anyone rates.");
  const key: Record<string, { A: string; B: string }> = {};
  const pages: string[] = [];
  const rows = [COLUMNS.join(",")];
  for (const b of briefs()) {
    if (!existsSync(at("briefready", `${b.id}.json`)) || !existsSync(at("chatgpt", `${b.id}.txt`))) {
      console.log(`${b.id}: skipped, one of the answers is missing`);
      continue;
    }
    const saved = JSON.parse(read("briefready", `${b.id}.json`));
    if (saved.hash !== hash(b.text)) throw new Error(`${b.id} changed after BriefReady reviewed it`);
    const ours = plain(asPlainText(Review.parse(saved.review)));
    const theirs = plain(read("chatgpt", `${b.id}.txt`));
    const oursFirst = randomInt(2) === 0;
    key[b.id] = oursFirst ? { A: "BriefReady", B: "ChatGPT" } : { A: "ChatGPT", B: "BriefReady" };
    pages.push(`# Brief ${b.id}\n\nBefore you read the answers, write down every decision that could change your price or date and that this message doesn't settle.\n\n~~~text\n${b.text}\n~~~\n\n## Answer A\n\n~~~text\n${oursFirst ? ours : theirs}\n~~~\n\n## Answer B\n\n~~~text\n${oursFirst ? theirs : ours}\n~~~\n`);
    rows.push(`${b.id},A,,,,`, `${b.id},B,,,,`);
  }
  writeFileSync(at("sheet.md"), pages.join("\n---\n\n"));
  writeFileSync(at("ratings.csv"), rows.join("\n") + "\n");
  writeFileSync(at("key.json"), JSON.stringify(key, null, 2));
  console.log(`${pages.length} briefs in ${at("sheet.md")}. Give the rater sheet.md and ratings.csv. Never key.json.`);
}

function scoreSheet() {
  const key = JSON.parse(read("key.json")) as Record<string, { A: string; B: string }>;
  const [head, ...lines] = read("ratings.csv").replace(/^\ufeff/, "").split("\n");
  if (head.trim() !== COLUMNS.join(",")) throw new Error(`The first line must be: ${COLUMNS.join(",")}`);
  type Row = { brief: string; who: string; missed: number; wrong: number; seconds: number; send: boolean };
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const [n, line] of lines.entries()) {
    const [brief, answer, missed, wrong, seconds, send] = line.split(",").map((c) => c.trim());
    // Excel turns 01 into 1.
    const id = key[brief] ? brief : Object.keys(key).find((k) => Number(k) === Number(brief));
    const ok = id && (answer === "A" || answer === "B") && [missed, wrong, seconds].every((x) => /^\d+$/.test(x ?? "")) && /^(?:yes|no)$/i.test(send ?? "");
    if (!ok) throw new Error(`Line ${n + 2} isn't filled in correctly: ${line}`);
    if (seen.has(id + answer)) throw new Error(`Line ${n + 2} repeats brief ${id}, answer ${answer}`);
    seen.add(id + answer);
    rows.push({ brief: id, who: key[id][answer as "A" | "B"], missed: +missed, wrong: +wrong, seconds: +seconds, send: /yes/i.test(send) });
  }
  if (rows.length !== Object.keys(key).length * 2) throw new Error("Every brief needs a line for A and a line for B");
  const median = (xs: number[]) => {
    const s = xs.toSorted((a, b) => a - b);
    return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
  };
  const total = rows.length / 2;
  console.log(`${total} real briefs, rated blind${total < 30 ? `. Fewer than the 30 planned, so say so` : ""}\n`);
  for (const who of ["BriefReady", "ChatGPT"]) {
    const mine = rows.filter((r) => r.who === who);
    const sum = (f: (r: Row) => number) => mine.reduce((n, r) => n + f(r), 0);
    console.log(`${who}\n  Critical gaps missed:   ${sum((r) => r.missed)}, in ${mine.filter((r) => r.missed).length} briefs\n  Wrongly confirmed:      ${sum((r) => r.wrong)}, in ${mine.filter((r) => r.wrong).length} briefs\n  Median time to send:    ${median(mine.map((r) => r.seconds))} seconds\n  Would send the message: ${mine.filter((r) => r.send).length} of ${total}\n`);
  }
  const better = (f: (r: Row) => number) => {
    const diff = Object.keys(key).map((b) => f(rows.find((r) => r.brief === b && r.who === "ChatGPT")!) - f(rows.find((r) => r.brief === b && r.who === "BriefReady")!));
    return `BriefReady better on ${diff.filter((d) => d > 0).length}, equal on ${diff.filter((d) => d === 0).length}, worse on ${diff.filter((d) => d < 0).length}`;
  };
  console.log(`Brief by brief\n  Critical gaps:     ${better((r) => r.missed)}\n  Wrongly confirmed: ${better((r) => r.wrong)}\n  Time to send:      ${better((r) => r.seconds)}`);
}

const commands: Record<string, () => void | Promise<void>> = { prepare, run, sheet, score: scoreSheet };
const command = commands[process.argv[2]];
if (!command) console.log("Use: prepare, run, sheet or score. See eval/BLIND.md");
else Promise.resolve().then(command).catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
