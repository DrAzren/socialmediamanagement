"use client";
import * as React from "react";

type Item = { name?: string | number; value?: number | string | null; color?: string; dataKey?: string | number };
export function ChartTooltip({ active, payload, label, labelFormatter, nameFormatter }: { active?: boolean; payload?: Item[]; label?: string | number; labelFormatter?: (l: string | number) => React.ReactNode; nameFormatter?: (n: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border-strong bg-surface-3/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      {label !== undefined && <div className="mb-1 font-medium text-fg">{labelFormatter ? labelFormatter(label) : label}</div>}
      <div className="space-y-0.5">
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5 text-muted"><span className="size-2 rounded-sm" style={{ background: p.color }} />{nameFormatter ? nameFormatter(String(p.name ?? p.dataKey)) : p.name}</span>
            <span className="font-mono tabular-nums text-fg">{p.value ?? "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
