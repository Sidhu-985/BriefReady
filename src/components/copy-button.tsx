"use client";

import { useRef, useState } from "react";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Some in-app browsers block the clipboard API.
    const box = document.createElement("textarea");
    box.value = text;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

type Props = { label: string; getText: () => string; primary?: boolean; disabled?: boolean; onCopied?: () => void };

export function CopyButton({ label, getText, primary = false, disabled = false, onCopied }: Props) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={async () => {
        const ok = await copyText(getText());
        if (ok) onCopied?.();
        setState(ok ? "done" : "failed");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setState("idle"), 2500);
      }}
      className={
        primary
          ? "rounded-lg bg-lamp px-4 py-2 font-semibold text-night hover:bg-[#ffc75f] disabled:opacity-50"
          : "rounded-lg border border-line px-4 py-2 font-medium hover:bg-raised"
      }
    >
      <span aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Couldn't copy. Select the text instead" : label}
      </span>
    </button>
  );
}
