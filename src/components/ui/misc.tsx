"use client";
import * as React from "react";
import * as SwitchP from "@radix-ui/react-switch";
import * as TooltipP from "@radix-ui/react-tooltip";
import * as Tabs from "@radix-ui/react-tabs";
import { animate, motion, useInView, useMotionValue, useTransform } from "framer-motion";
import { cn } from "@/lib/client/cn";

export function Switch({ checked, onCheckedChange, disabled, id }: { checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean; id?: string }) {
  return (
    <SwitchP.Root id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} className="relative h-5 w-9 shrink-0 rounded-full bg-surface-3 ring-1 ring-border-strong transition-colors data-[state=checked]:bg-violet-500 ring-focus disabled:opacity-50">
      <SwitchP.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchP.Root>
  );
}

export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipP.Root delayDuration={200}>
      <TooltipP.Trigger asChild>{children}</TooltipP.Trigger>
      <TooltipP.Portal>
        <TooltipP.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-lg border border-border-strong bg-surface-3 px-2.5 py-1.5 text-xs text-fg shadow-xl">
          {content}
        </TooltipP.Content>
      </TooltipP.Portal>
    </TooltipP.Root>
  );
}
export const TooltipProvider = TooltipP.Provider;

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/5", className)}>
      <motion.div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400" initial={{ width: 0 }} animate={{ width: `${Math.round(value * 100)}%` }} transition={{ ease: "easeOut" }} />
    </div>
  );
}

export function AnimatedNumber({ value, className, format = (n: number) => Math.round(n).toLocaleString() }: { value: number; className?: string; format?: (n: number) => string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  React.useEffect(() => {
    if (!inView) return;
    const controls = animate(mv, value, { duration: 1.1, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [inView, value, mv]);
  return <motion.span ref={ref} className={className}>{text}</motion.span>;
}

export function SegTabs<T extends string>({ value, onChange, items, className, layoutId = "seg" }: { value: T; onChange: (v: T) => void; items: { value: T; label: React.ReactNode }[]; className?: string; layoutId?: string }) {
  return (
    <div className={cn("inline-flex rounded-xl border border-border bg-bg-elev/70 p-1", className)} role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn("relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ring-focus", value === it.value ? "text-fg" : "text-muted hover:text-fg")}
        >
          {value === it.value && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-lg bg-surface-3 ring-1 ring-border-strong" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <span className="relative flex items-center gap-1.5">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export { Tabs };

export function EmptyState({ icon, title, description, action, className }: { icon: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong/70 px-6 py-14 text-center", className)}>
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-cyan-400/10 text-violet-300 ring-1 ring-violet-400/20 [&_svg]:size-5">{icon}</div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Callout({ tone = "info", title, children, className, icon }: { tone?: "info" | "warn" | "error" | "success" | "demo"; title?: React.ReactNode; children?: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  const t = {
    info: "border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-100",
    warn: "border-amber-400/25 bg-amber-400/[0.07] text-amber-100",
    error: "border-rose-400/25 bg-rose-500/[0.08] text-rose-100",
    success: "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-100",
    demo: "border-fuchsia-400/25 bg-fuchsia-500/[0.07] text-fuchsia-100",
  }[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", t, className)}>
      {icon && <div className="mt-0.5 shrink-0 [&_svg]:size-4">{icon}</div>}
      <div className="min-w-0">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={cn("text-[13px] leading-relaxed opacity-85", title && "mt-0.5")}>{children}</div>}
      </div>
    </div>
  );
}
