import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";

export const metadata = { title: "Setup" };

export default function SetupPage() {
  return <Suspense><AuthScreen mode="setup" /></Suspense>;
}
