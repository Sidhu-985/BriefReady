import type { ReactNode } from "react";
import { fieldLabel } from "@/lib/briefready/checklist";
import type { Item } from "@/lib/briefready/types";
import { STATUS } from "./status";

type Props = { text: string; items: Item[]; active: string | null; onActive: (id: string | null) => void };

/** The request with each quoted part marked. Where two quotes overlap, the shorter one shows. */
export function Highlighted({ text, items, active, onActive }: Props) {
  const owner: (Item | null)[] = new Array(text.length).fill(null);
  const quoted = items.filter((i) => i.span && i.status !== "missing");
  const size = (i: Item) => i.span![1] - i.span![0];
  for (const i of quoted.toSorted((a, b) => size(b) - size(a))) owner.fill(i, ...i.span!);
  const current = quoted.find((i) => i.id === active);
  if (current) owner.fill(current, ...current.span!);

  const parts: ReactNode[] = [];
  let at = 0;
  while (at < text.length) {
    const who = owner[at];
    let end = at + 1;
    while (end < text.length && owner[end] === who) end++;
    const piece = text.slice(at, end);
    if (!who) {
      parts.push(<span key={at} className={current ? "opacity-60" : ""}>{piece}</span>);
    } else {
      const tone = current && current.id !== who.id ? "opacity-45" : current ? "outline-2 outline-current" : "";
      parts.push(
        <mark
          key={at}
          title={`${STATUS[who.status].label}: ${fieldLabel(who.field)}`}
          onMouseEnter={() => onActive(who.id)}
          onMouseLeave={() => onActive(null)}
          className={`rounded-sm px-0.5 py-1 text-inherit underline decoration-2 underline-offset-4 ${STATUS[who.status].mark} ${tone}`}
        >
          {piece}
          <span className="sr-only"> ({STATUS[who.status].label})</span>
        </mark>,
      );
    }
    at = end;
  }
  return <>{parts}</>;
}
