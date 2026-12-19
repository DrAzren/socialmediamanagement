import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Repurpose } from "@/components/repurpose/repurpose";

export const metadata = { title: "Repurpose" };

export default function Page() {
  return (
    <>
      <PageHeader title="Content repurposing" description="Turn one original video into TikTok, Reels, Shorts, Facebook and Threads versions with platform-specific captions. Every variation waits for your approval." />
      <Suspense><Repurpose /></Suspense>
    </>
  );
}
