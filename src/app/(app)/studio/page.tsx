import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { CreativeStudio } from "@/components/studio/creative-studio";

export const metadata = { title: "AI Creative Studio" };

export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Powered by Higgsfield AI" title="AI Creative Studio" description="Cinematic B-roll, animated backgrounds, posters, campaign visuals, Reels and thumbnails, with a price quote before every generation." />
      <Suspense><CreativeStudio /></Suspense>
    </>
  );
}
