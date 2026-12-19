"use client";
import * as React from "react";
import { X, Hash } from "lucide-react";
import { normalizeHashtag } from "@/lib/platforms/format";
import { cn } from "@/lib/client/cn";

export function HashtagInput({ value, onChange, max, placeholder = "Add hashtags…", disabled }: { value: string[]; onChange: (v: string[]) => void; max?: number; placeholder?: string; disabled?: boolean }) {
  const [draft, setDraft] = React.useState("");
  const commit = (raw: string) => {
    const tags = raw.split(/[\s,]+/).map(normalizeHashtag).filter(Boolean);
    if (!tags.length) return;
    const next = [...value];
    for (const t of tags) if (!next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t);
    onChange(next);
    setDraft("");
  };
  return (
    <div className={cn("flex min-h-10 flex-wrap items-center gap-1.5 rounded-xl border border-border bg-bg-elev/70 px-2 py-1.5 focus-within:border-violet-400/60 focus-within:ring-2 focus-within:ring-violet-500/20", disabled && "opacity-50")}>
      <Hash className="ml-1 size-3.5 text-subtle" />
      {value.map((t, i) => (
        <span key={t} className={cn("flex items-center gap-1 rounded-md px-2 py-0.5 text-xs", max !== undefined && i >= max ? "bg-rose-500/15 text-rose-200 line-through" : "bg-violet-500/15 text-violet-100")}>
          {t}
          {!disabled && <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove ${t}`} className="opacity-60 hover:opacity-100"><X className="size-3" /></button>}
        </span>
      ))}
      <input
        disabled={disabled}
        value={draft}
        onChange={(e) => (/[\s,]$/.test(e.target.value) ? commit(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(draft); }
          if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => commit(draft)}
        onPaste={(e) => { e.preventDefault(); commit(e.clipboardData.getData("text")); }}
        placeholder={value.length ? "" : placeholder}
        className="min-w-24 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-subtle"
      />
    </div>
  );
}

export function Counter({ value, max, label, warnAt = 0.9 }: { value: number; max?: number; label?: string; warnAt?: number }) {
  const over = max !== undefined && value > max;
  const warn = max !== undefined && !over && value > max * warnAt;
  return (
    <span className={cn("font-mono text-[11px] tabular-nums", over ? "text-rose-300" : warn ? "text-amber-300" : "text-subtle")}>
      {label ? `${label} ` : ""}{value.toLocaleString()}{max !== undefined ? ` / ${max.toLocaleString()}` : ""}
    </span>
  );
}
