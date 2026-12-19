"use client";
import * as React from "react";
import { Filter, X } from "lucide-react";
import { Select } from "@/components/ui/input";
import { CONTENT_TYPES, PLATFORMS, PLATFORM_META, STATUS_META } from "@/lib/platforms/meta";

export type Filters = { platform: string; contentType: string; status: string };
export const EMPTY_FILTERS: Filters = { platform: "", contentType: "", status: "" };

const POST_STATUSES = ["DRAFT", "SCHEDULED", "PUBLISHING", "PUBLISHED", "PARTIALLY_PUBLISHED", "FAILED", "REQUIRES_MANUAL_ACTION"];

export function FilterBar({ value, onChange, children, statuses = POST_STATUSES }: { value: Filters; onChange: (f: Filters) => void; children?: React.ReactNode; statuses?: string[] }) {
  const active = value.platform || value.contentType || value.status;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Filter className="size-4 text-subtle" />
      {children}
      <Select aria-label="Platform" value={value.platform} onChange={(e) => onChange({ ...value, platform: e.target.value })} className="h-9 w-auto min-w-36 text-xs">
        <option value="">All platforms</option>
        {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_META[p].name}</option>)}
      </Select>
      <Select aria-label="Content type" value={value.contentType} onChange={(e) => onChange({ ...value, contentType: e.target.value })} className="h-9 w-auto min-w-32 text-xs">
        <option value="">All content</option>
        {CONTENT_TYPES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </Select>
      {statuses.length > 0 && (
        <Select aria-label="Status" value={value.status} onChange={(e) => onChange({ ...value, status: e.target.value })} className="h-9 w-auto min-w-32 text-xs">
          <option value="">All statuses</option>
          {statuses.map((s) => <option key={s} value={s}>{STATUS_META[s]?.label ?? s}</option>)}
        </Select>
      )}
      {active && (
        <button onClick={() => onChange(EMPTY_FILTERS)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-white/5 hover:text-fg">
          <X className="size-3" /> Clear
        </button>
      )}
    </div>
  );
}

export function toQuery(params: Record<string, string | number | null | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== "" && v !== null && v !== undefined) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}
