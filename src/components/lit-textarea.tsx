"use client";

import { useMemo, type ReactNode } from "react";
import { findVague } from "@/lib/briefready/rules";
import { MAX_REQUEST_CHARS } from "@/lib/briefready/types";

type Props = { id: string; value: string; onChange: (v: string) => void; placeholder: string };

/** Vague words glow as you type or paste. Runs the same rules the server uses. */
export function LitTextarea({ id, value, onChange, placeholder }: Props) {
  const mirror = useMemo(() => {
    const out: ReactNode[] = [];
    let at = 0;
    for (const h of findVague(value)) {
      out.push(value.slice(at, h.span[0]));
      out.push(<span key={h.span[0]} className="lamp-word">{h.quote}</span>);
      at = h.span[1];
    }
    out.push(value.slice(at));
    return out;
  }, [value]);

  return (
    <div className="max-h-[46vh] overflow-y-auto">
      <div className="lit min-h-36 font-theirs text-lg leading-relaxed sm:text-xl sm:leading-relaxed">
        <div aria-hidden="true">{mirror}{"\u200b"}</div>
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          maxLength={MAX_REQUEST_CHARS}
          spellCheck={false}
        />
      </div>
    </div>
  );
}
