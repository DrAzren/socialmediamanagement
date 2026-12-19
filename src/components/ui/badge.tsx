import * as React from "react";
import { cn } from "@/lib/client/cn";
import { STATUS_META } from "@/lib/platforms/meta";

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset bg-white/[0.04] text-muted ring-white/10", className)} {...props} />;
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const m = STATUS_META[status] ?? STATUS_META.DRAFT;
  return (
    <Badge className={cn(m.className, className)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </Badge>
  );
}
