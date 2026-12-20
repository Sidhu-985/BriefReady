import type { Status } from "@/lib/briefready/types";

export const STATUS: Record<Status, { label: string; help: string; text: string; mark: string }> = {
  confirmed: { label: "Confirmed", help: "The client said it. The quote is checked against the request.", text: "text-said", mark: "bg-said/15 decoration-said" },
  unclear: { label: "Unclear", help: "The client said something, but it could mean several things.", text: "text-lamp", mark: "bg-lamp/15 decoration-lamp decoration-wavy" },
  missing: { label: "Missing", help: "On the website checklist, but not in the request.", text: "text-gap", mark: "bg-gap/15 decoration-gap" },
};

/** A different shape for each label, so colour is never the only signal. */
export function StatusIcon({ status, className = "" }: { status: Status; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`size-5 shrink-0 ${STATUS[status].text} ${className}`}
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      {status === "confirmed" && <path d="M4 10.5 8.2 15 16 5.5" />}
      {status === "unclear" && <path d="M3 8q3.5-4 7 0t7 0M3 13.5q3.5-4 7 0t7 0" />}
      {status === "missing" && <rect x="4" y="4" width="12" height="12" rx="2" strokeDasharray="3 3.4" />}
    </svg>
  );
}
