import { cn } from "@/lib/client/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-500 via-indigo-500 to-cyan-400 shadow-[0_8px_30px_-8px_rgba(139,92,246,0.8)]", className)}>
      <svg viewBox="0 0 32 32" className="size-5 text-white" fill="none" aria-hidden>
        <path d="M16 4 5 27h5.2l2-4.6h7.6l2 4.6H27L16 4Zm-2.1 14.4L16 13.3l2.1 5.1h-4.2Z" fill="currentColor" />
      </svg>
      <span className="absolute inset-0 bg-gradient-to-t from-black/20 to-white/10" />
    </span>
  );
}
