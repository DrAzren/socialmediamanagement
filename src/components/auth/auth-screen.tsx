"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Callout } from "@/components/ui/misc";
import { LogoMark } from "@/components/shell/logo";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { PLATFORMS } from "@/lib/platforms/meta";

type Status = { hasUser: boolean; authenticated: boolean; setupTokenRequired: boolean; secretsConfigured: boolean };

export function AuthScreen({ mode }: { mode: "login" | "setup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = React.useState<Status | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", email: "", password: "", setupToken: "" });

  React.useEffect(() => {
    api<Status>("/api/auth/status").then((s) => {
      setStatus(s);
      if (s.authenticated) router.replace("/");
      else if (mode === "login" && !s.hasUser) router.replace("/setup");
      else if (mode === "setup" && s.hasUser) router.replace("/login");
    }).catch(() => {});
  }, [mode, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") await api("/api/auth/login", { body: { email: form.email, password: form.password } });
      else await api("/api/auth/setup", { body: { name: form.name, email: form.email, password: form.password, setupToken: form.setupToken || undefined } });
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (err) {
      toast.error(errMsg(err));
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="relative grid min-h-screen overflow-hidden lg:grid-cols-[1.1fr_1fr]">
      {/* Cinematic side */}
      <div className="relative hidden overflow-hidden border-r border-border lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(139,92,246,0.35),transparent_55%),radial-gradient(ellipse_at_80%_80%,rgba(34,211,238,0.22),transparent_50%)]" />
        <div className="absolute inset-0 grid-bg opacity-70 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <motion.div aria-hidden className="absolute left-1/2 top-1/2 size-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-400/15" animate={{ rotate: 360 }} transition={{ duration: 80, repeat: Infinity, ease: "linear" }}>
          {PLATFORMS.map((p, i) => {
            const a = (i / PLATFORMS.length) * Math.PI * 2;
            return (
              <motion.div key={p} className="absolute" style={{ left: `${(50 + 50 * Math.cos(a)).toFixed(3)}%`, top: `${(50 + 50 * Math.sin(a)).toFixed(3)}%`, translateX: "-50%", translateY: "-50%" }} animate={{ rotate: -360 }} transition={{ duration: 80, repeat: Infinity, ease: "linear" }}>
                <PlatformIcon platform={p} size="lg" className="shadow-xl shadow-black/40" />
              </motion.div>
            );
          })}
        </motion.div>
        <div aria-hidden className="absolute left-1/2 top-1/2 size-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/10" />
        <div className="absolute inset-x-0 bottom-0 p-12">
          <motion.h2 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.7 }} className="font-display text-4xl font-semibold leading-tight tracking-tight">
            <span className="text-gradient">One command center</span>
            <br /> for every story you tell.
          </motion.h2>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} className="mt-3 max-w-md text-sm text-muted">
            Compose once, tailor per platform, schedule in Malaysia time, and publish through official APIs. Everything else becomes a clear manual task.
          </motion.p>
        </div>
      </div>

      {/* Form side */}
      <div className="relative flex items-center justify-center px-6 py-12">
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3">
            <LogoMark className="size-11" />
            <div>
              <div className="font-display text-lg font-semibold">AZREN Social Hub</div>
              <div className="text-xs text-muted">Your personal social media command center</div>
            </div>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{mode === "login" ? "Welcome back" : "Create your admin account"}</h1>
          <p className="mt-1 text-sm text-muted">{mode === "login" ? "Sign in to manage your content." : "This hub is for a single administrator. Setup is disabled after this step."}</p>

          {status && !status.secretsConfigured && (
            <Callout tone="error" className="mt-5" title="Server secrets missing">Set SESSION_SECRET and ENCRYPTION_KEY in your environment before signing in.</Callout>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "setup" && (
              <div>
                <Label htmlFor="name">Display name</Label>
                <IconInput icon={<User />}><Input id="name" required value={form.name} onChange={set("name")} className="pl-10" placeholder="Azren" autoComplete="name" /></IconInput>
              </div>
            )}
            <div>
              <Label htmlFor="email">Email</Label>
              <IconInput icon={<Mail />}><Input id="email" type="email" required value={form.email} onChange={set("email")} className="pl-10" placeholder="you@example.com" autoComplete="email" /></IconInput>
            </div>
            <div>
              <Label htmlFor="password" hint={mode === "setup" ? "min. 10 characters" : undefined}>Password</Label>
              <IconInput icon={<Lock />}><Input id="password" type="password" required minLength={mode === "setup" ? 10 : 1} value={form.password} onChange={set("password")} className="pl-10" autoComplete={mode === "login" ? "current-password" : "new-password"} /></IconInput>
            </div>
            {mode === "setup" && status?.setupTokenRequired && (
              <div>
                <Label htmlFor="token">Setup token</Label>
                <IconInput icon={<KeyRound />}><Input id="token" required value={form.setupToken} onChange={set("setupToken")} className="pl-10" placeholder="SETUP_TOKEN from your environment" /></IconInput>
              </div>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
              {mode === "login" ? "Sign in" : "Create account"} <ArrowRight />
            </Button>
          </form>
          <div className="mt-8 flex items-center gap-2 text-xs text-subtle">
            <ShieldCheck className="size-3.5 text-emerald-400/80" /> Encrypted tokens · HTTP-only session · No social passwords stored
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function IconInput({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subtle [&_svg]:size-4">{icon}</span>
      {children}
    </div>
  );
}
