"use client";
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/client/cn";

const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 ring-focus disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-gradient-to-br from-violet-500 via-violet-600 to-indigo-600 text-white shadow-[0_8px_24px_-10px_rgba(139,92,246,0.8)] hover:shadow-[0_10px_30px_-8px_rgba(139,92,246,0.95)] hover:brightness-110",
        secondary: "bg-surface-2 text-fg border border-border hover:border-border-strong hover:bg-surface-3",
        ghost: "text-muted hover:text-fg hover:bg-white/[0.04]",
        outline: "border border-border-strong text-fg hover:bg-white/[0.04]",
        danger: "bg-rose-500/15 text-rose-300 border border-rose-500/25 hover:bg-rose-500/25",
        cyan: "bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950 shadow-[0_8px_24px_-10px_rgba(34,211,238,0.8)] hover:brightness-110",
      },
      size: { sm: "h-8 px-3 text-xs", md: "h-10 px-4", lg: "h-12 px-6 text-base", icon: "h-9 w-9", "icon-sm": "h-7 w-7 rounded-lg" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? children : (<>{loading && <Loader2 className="animate-spin" />}{children}</>)}
    </Comp>
  );
});
Button.displayName = "Button";
