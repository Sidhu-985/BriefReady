import { STATUS, StatusIcon } from "./status";

const STEPS = [
  { by: "Code", title: "Rules read it first", text: "Fixed rules find vague words, dates and amounts, so they're caught even if the AI misses them." },
  { by: "AI", title: "The AI lists what's stated", text: "Each point must come with the client's exact words." },
  { by: "Code", title: "Every quote is checked", text: "If the words aren't in the message, or don't support the point, it can't be marked Confirmed. The AI gets one more try." },
  { by: "AI and code", title: "Gaps are looked up", text: "The message is compared with 11 decisions a website needs, from pages to who writes the text." },
  { by: "You", title: "You have the last word", text: "Change any label, edit any line, then copy. Nothing is sent for you." },
];

export function Explain() {
  return (
    <section className="mx-auto grid max-w-6xl gap-x-16 gap-y-14 px-5 py-16 sm:px-8 lg:grid-cols-[5fr_7fr]">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Three labels, no guesses</h2>
        <dl className="mt-6 space-y-6">
          {(["confirmed", "unclear", "missing"] as const).map((s) => (
            <div key={s} className="grid grid-cols-[1.25rem_1fr] gap-x-3">
              <StatusIcon status={s} className="mt-1" />
              <div>
                <dt className={`text-lg font-semibold ${STATUS[s].text}`}>{STATUS[s].label}</dt>
                <dd className="text-dim">{STATUS[s].help}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <h2 className="text-3xl font-bold tracking-tight">How a point gets confirmed</h2>
        <ol className="mt-6">
          {STEPS.map((s) => (
            <li key={s.title} className="grid gap-x-6 border-t border-line py-4 sm:grid-cols-[7rem_1fr]">
              <span className={s.by === "You" ? "text-lamp" : "text-dim"}>{s.by}</span>
              <span>
                <strong className="font-semibold">{s.title}.</strong> <span className="text-dim">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
