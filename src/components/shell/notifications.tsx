"use client";
import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck, CircleAlert, CircleCheck, Hand, Info, Sparkles } from "lucide-react";
import { api } from "@/lib/client/api";
import { relativeTime } from "@/lib/time";
import { cn } from "@/lib/client/cn";

type Notification = { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

const ICON: Record<string, React.ReactNode> = {
  failed: <CircleAlert className="size-4 text-rose-300" />,
  higgsfield: <Sparkles className="size-4 text-fuchsia-300" />,
  success: <CircleCheck className="size-4 text-emerald-300" />,
  manual: <Hand className="size-4 text-orange-300" />,
};

export function NotificationsBell() {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api<{ items: Notification[]; unread: number }>("/api/notifications"), refetchInterval: 30_000 });
  const markRead = useMutation({ mutationFn: () => api("/api/notifications", { method: "PATCH" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const unread = data?.unread ?? 0;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="relative grid size-9 place-items-center rounded-xl text-muted hover:bg-white/5 hover:text-fg ring-focus" aria-label={`Notifications (${unread} unread)`}>
        <Bell className="size-[18px]" />
        <AnimatePresence>
          {unread > 0 && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-bg">
              {unread > 9 ? "9+" : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-[360px] max-w-[calc(100vw-1rem)] card overflow-hidden p-0 shadow-2xl shadow-black/50 data-[state=open]:animate-in">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="text-sm font-semibold">Notifications</div>
            <button disabled={!unread} onClick={() => markRead.mutate()} className="flex items-center gap-1 text-xs text-muted hover:text-fg disabled:opacity-40">
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {!data?.items.length && <div className="px-4 py-10 text-center text-sm text-muted">You&apos;re all caught up.</div>}
            {data?.items.map((n) => {
              const inner = (
                <div className={cn("flex gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]", !n.readAt && "bg-violet-500/[0.04]")}>
                  <div className="mt-0.5">{ICON[n.type] ?? <Info className="size-4 text-cyan-300" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13px] font-medium leading-snug">{n.title}</div>
                      {!n.readAt && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-violet-400" />}
                    </div>
                    {n.body && <div className="mt-0.5 line-clamp-2 text-xs text-muted">{n.body}</div>}
                    <div className="mt-1 text-[11px] text-subtle">{relativeTime(n.createdAt)}</div>
                  </div>
                </div>
              );
              return n.link ? <Link key={n.id} href={n.link} onClick={() => setOpen(false)} className="block border-b border-border/60 last:border-0">{inner}</Link> : <div key={n.id} className="border-b border-border/60 last:border-0">{inner}</div>;
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
