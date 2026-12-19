"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/misc";

type MotionPref = { reduced: boolean; setReduced: (v: boolean) => void };
const MotionPrefContext = React.createContext<MotionPref>({ reduced: false, setReduced: () => {} });
export const useMotionPref = () => React.useContext(MotionPrefContext);

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1 } } }),
  );
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduced);
  }, [reduced]);
  return (
    <QueryClientProvider client={client}>
      <MotionPrefContext.Provider value={{ reduced, setReduced }}>
        <MotionConfig reducedMotion={reduced ? "always" : "user"}>
          <TooltipProvider>
            {children}
            <Toaster
              theme="dark"
              position="bottom-right"
              toastOptions={{ classNames: { toast: "!bg-surface-2 !border-border-strong !text-fg !rounded-xl", description: "!text-muted" } }}
            />
          </TooltipProvider>
        </MotionConfig>
      </MotionPrefContext.Provider>
    </QueryClientProvider>
  );
}
