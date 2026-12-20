import type { TraceStep } from "@/lib/briefready/types";

const TONE: Record<TraceStep["kind"], string> = { ok: "text-said", warn: "text-lamp", info: "text-dim" };

export function TraceLine({ step }: { step: TraceStep }) {
  return (
    <li className="arrive flex flex-wrap gap-x-2">
      <span className={TONE[step.kind]}>{step.node}</span>
      <span className="text-dim">{step.message}</span>
    </li>
  );
}
