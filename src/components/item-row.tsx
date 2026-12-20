import { WEBSITE_CHECKLIST, fieldLabel, OTHER_LABEL } from "@/lib/briefready/checklist";
import type { FieldId, Item, Status } from "@/lib/briefready/types";
import { STATUS, StatusIcon } from "./status";

export const STATUS_ORDER: Status[] = ["confirmed", "unclear", "missing"];
export const inputStyle =
  "rounded-md border border-transparent bg-transparent px-2 py-1 hover:border-line focus:border-lamp focus:bg-night focus:outline-none";

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-8 shrink-0 place-items-center rounded-md text-dim hover:bg-raised hover:text-paper">
      <svg viewBox="0 0 20 20" className="size-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M5 5l10 10M15 5 5 15" />
      </svg>
    </button>
  );
}

/** Who found the point. Confirmed always means code checked the quote, whoever found it. */
const FOUND: Record<Item["source"], string> = { model: "Found by AI", rules: "Found by rules", user: "Changed by you" };

type Props = {
  item: Item;
  active: boolean;
  onActive: (id: string | null) => void;
  onText: (text: string) => void;
  onStatus: (status: Status) => void;
  onField: (field: FieldId) => void;
  onRemove: () => void;
};

export function ItemRow({ item, active, onActive, onText, onStatus, onField, onRemove }: Props) {
  const addedByUser = item.source === "user" && !item.quote;
  return (
    <li
      onMouseEnter={() => onActive(item.id)}
      onMouseLeave={() => onActive(null)}
      onFocus={() => onActive(item.id)}
      onBlur={() => onActive(null)}
      className={`grid grid-cols-[1.25rem_1fr] gap-x-3 border-t border-line py-3 ${active ? "bg-panel" : ""}`}
    >
      <StatusIcon status={item.status} className="mt-1.5" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {item.status === "missing" ? (
            <span className="flex-1 py-1 font-semibold">{fieldLabel(item.field)}</span>
          ) : (
            <input
              id={`text-${item.id}`}
              aria-label="Point"
              value={item.text}
              placeholder="Type what was agreed"
              onChange={(e) => onText(e.target.value)}
              className={`-ml-2 min-w-40 flex-1 font-semibold ${inputStyle}`}
            />
          )}
          <select
            aria-label={`Label for ${item.text || "this point"}`}
            value={item.status}
            onChange={(e) => onStatus(e.target.value as Status)}
            className={`rounded-md border border-line bg-night px-2 py-1 text-sm ${STATUS[item.status].text}`}
          >
            {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
          </select>
          <RemoveButton label={`Remove ${item.text || "this point"}`} onClick={onRemove} />
        </div>
        {item.reply?.question && !item.text.startsWith(item.reply.question) && <p className="mt-0.5 text-sm text-dim">You asked: {item.reply.question}</p>}
        {item.quote && <p className="mt-0.5 font-theirs text-dim italic">&ldquo;{item.quote}&rdquo;</p>}
        {item.why && <p className="mt-0.5 text-sm">{item.why}</p>}
        {item.status !== "missing" && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-dim">
            {addedByUser ? (
              <select aria-label="Decision" value={item.field} onChange={(e) => onField(e.target.value as FieldId)} className="rounded-md border border-line bg-night px-2 py-1">
                {WEBSITE_CHECKLIST.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                <option value="other">{OTHER_LABEL}</option>
              </select>
            ) : (
              fieldLabel(item.field)
            )}
            {item.reply && <span className="rounded-full border border-said/50 px-2 text-xs leading-5 text-said">From {item.reply.n ? `reply ${item.reply.n + 1}` : "the reply"}</span>}
            <span className={`rounded-full border px-2 text-xs leading-5 ${item.source === "user" ? "border-lamp/50 text-lamp" : "border-line"}`}>{addedByUser ? "Added by you" : FOUND[item.source]}</span>
          </p>
        )}
      </div>
    </li>
  );
}
