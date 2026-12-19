"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronsLeft, LogOut, Menu, Plus, Settings, X, FlaskConical, Link2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/client/cn";
import { api } from "@/lib/client/api";
import { useIntegrations, useMe } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/misc";
import { GROUP_LABEL, NAV, isActive, type NavItem } from "./nav";
import { LogoMark } from "./logo";
import { NotificationsBell } from "./notifications";
import { useMotionPref } from "./providers";

const COLLAPSE_KEY = "azren.sidebar.collapsed";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { data: me } = useMe();
  const { setReduced } = useMotionPref();

  React.useEffect(() => setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1"), []);
  React.useEffect(() => setMobileOpen(false), [pathname]);
  React.useEffect(() => { if (me?.settings) setReduced(Boolean(me.settings.reducedMotion)); }, [me?.settings, setReduced]);

  const toggle = () => setCollapsed((c) => { localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); return !c; });

  return (
    <div className="relative flex min-h-screen">
      <Backdrop />
      {/* Desktop sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 76 : 260 }}
        transition={{ type: "spring", stiffness: 380, damping: 38 }}
        className="sticky top-0 z-30 hidden h-screen shrink-0 flex-col border-r border-border bg-bg-elev/70 backdrop-blur-xl lg:flex"
      >
        <SidebarContent collapsed={collapsed} onToggle={toggle} pathname={pathname} />
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-border bg-bg-elev lg:hidden"
              initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: "spring", stiffness: 380, damping: 38 }}
            >
              <button className="absolute right-3 top-4 rounded-lg p-1.5 text-muted hover:bg-white/5" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X className="size-4" /></button>
              <SidebarContent collapsed={false} pathname={pathname} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={pathname} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6, filter: "blur(2px)" }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="absolute -left-40 -top-40 size-[520px] rounded-full bg-violet-600/[0.13] blur-[120px] animate-float" />
      <div className="absolute -right-40 top-1/3 size-[460px] rounded-full bg-cyan-500/[0.08] blur-[120px] animate-float [animation-delay:-6s]" />
      <div className="absolute inset-0 grid-bg [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
    </div>
  );
}

function SidebarContent({ collapsed, onToggle, pathname }: { collapsed: boolean; onToggle?: () => void; pathname: string }) {
  const groups = Object.keys(GROUP_LABEL) as NavItem["group"][];
  return (
    <>
      <div className={cn("flex h-16 items-center gap-3 px-5", collapsed && "justify-center px-0")}>
        <Link href="/" className="flex items-center gap-3 ring-focus rounded-xl">
          <LogoMark />
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} className="leading-tight">
                <div className="font-display text-[15px] font-semibold tracking-tight">AZREN</div>
                <div className="text-[10px] font-medium uppercase tracking-[0.22em] text-muted">Social Hub</div>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
      </div>

      <div className={cn("px-4 pb-2", collapsed && "px-3")}>
        <Tip content="Create post" side="right">
          <Button asChild variant="primary" className={cn("w-full", collapsed && "px-0")}>
            <Link href="/create"><Plus />{!collapsed && <span>Create Post</span>}</Link>
          </Button>
        </Tip>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-2">
        {groups.map((g) => (
          <div key={g} className="mb-3">
            {!collapsed ? (
              <div className="px-3 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">{GROUP_LABEL[g]}</div>
            ) : (
              <div className="mx-auto my-2 h-px w-6 bg-border" />
            )}
            {NAV.filter((n) => n.group === g).map((item) => (
              <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} collapsed={collapsed} />
            ))}
          </div>
        ))}
      </nav>

      {onToggle && (
        <div className="border-t border-border p-3">
          <button onClick={onToggle} className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-muted hover:bg-white/[0.04] hover:text-fg ring-focus", collapsed && "justify-center px-0")} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <motion.span animate={{ rotate: collapsed ? 180 : 0 }}><ChevronsLeft className="size-4" /></motion.span>
            {!collapsed && "Collapse"}
          </button>
        </div>
      )}
    </>
  );
}

function NavLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      className={cn(
        "group relative mb-0.5 flex h-9 items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors ring-focus",
        active ? "text-fg" : "text-muted hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-500/20 via-violet-500/10 to-transparent ring-1 ring-violet-400/20" transition={{ type: "spring", stiffness: 420, damping: 36 }}>
          <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-violet-400 to-cyan-300" />
        </motion.span>
      )}
      {!active && <span className="absolute inset-0 rounded-xl opacity-0 transition-opacity group-hover:opacity-100 bg-white/[0.035]" />}
      <Icon className={cn("relative size-[18px] shrink-0 transition-colors", active ? "text-violet-300" : "group-hover:text-fg")} />
      {!collapsed && <span className="relative truncate">{item.label}</span>}
    </Link>
  );
  return collapsed ? <Tip content={item.label} side="right">{link}</Tip> : link;
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: integ } = useIntegrations();
  const current = NAV.find((n) => isActive(pathname, n.href));
  const anyPlatform = integ ? ["facebook", "instagram", "threads", "youtube", "tiktok"].some((k) => integ.status[k as "facebook"]) : true;

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    qc.clear();
    router.replace("/login");
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-bg/70 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <button className="rounded-lg p-2 text-muted hover:bg-white/5 lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu className="size-5" /></button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-muted">
          <span className="hidden sm:inline">AZREN Social Hub</span>
          {current && <span className="hidden sm:inline text-subtle"> / </span>}
          <span className="text-fg">{current?.label ?? ""}</span>
        </div>
      </div>
      {integ && !anyPlatform && (
        <Tip content="No platform API credentials are configured yet. Posts become manual publishing tasks until you connect accounts.">
          <Link href="/accounts" className="hidden items-center gap-1.5 rounded-full border border-fuchsia-400/25 bg-fuchsia-500/10 px-3 py-1 text-xs font-medium text-fuchsia-200 md:flex">
            <FlaskConical className="size-3.5" /> Demo mode · setup required
          </Link>
        </Tip>
      )}
      <div className="hidden items-center gap-1.5 rounded-full border border-border bg-surface/60 px-3 py-1 text-[11px] text-muted md:flex">
        <span className="size-1.5 rounded-full bg-emerald-400" /> MYT · Asia/Kuala_Lumpur
      </div>
      <NotificationsBell />
      <Button asChild variant="primary" size="sm" className="hidden sm:inline-flex">
        <Link href="/create"><Plus /> Create Post</Link>
      </Button>
      <Dropdown.Root>
        <Dropdown.Trigger className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-violet-500/40 to-cyan-400/30 text-sm font-semibold ring-1 ring-border-strong ring-focus" aria-label="Account menu">
          {(me?.name ?? me?.email ?? "A").slice(0, 1).toUpperCase()}
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content align="end" sideOffset={8} className="z-50 min-w-56 card p-1.5 shadow-2xl shadow-black/50">
            <div className="px-2.5 py-2">
              <div className="text-sm font-medium">{me?.name ?? "Admin"}</div>
              <div className="truncate text-xs text-muted">{me?.email}</div>
            </div>
            <Dropdown.Separator className="my-1 h-px bg-border" />
            <Dropdown.Item asChild><Link href="/settings" className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted outline-none data-[highlighted]:bg-white/5 data-[highlighted]:text-fg"><Settings className="size-4" /> Settings</Link></Dropdown.Item>
            <Dropdown.Item asChild><Link href="/accounts" className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted outline-none data-[highlighted]:bg-white/5 data-[highlighted]:text-fg"><Link2 className="size-4" /> Social accounts</Link></Dropdown.Item>
            <Dropdown.Separator className="my-1 h-px bg-border" />
            <Dropdown.Item onSelect={logout} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-rose-300 outline-none data-[highlighted]:bg-rose-500/10"><LogOut className="size-4" /> Sign out</Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </header>
  );
}
