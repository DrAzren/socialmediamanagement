import { Suspense } from "react";
import { Composer } from "@/components/composer/composer";

export const metadata = { title: "Create post" };

export default function Page() {
  return <Suspense><Composer /></Suspense>;
}
