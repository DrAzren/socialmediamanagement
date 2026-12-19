import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { ThumbnailStudio } from "@/components/thumbnails/studio";

export const metadata = { title: "Thumbnail Studio" };

export default function Page() {
  return (
    <>
      <PageHeader title="Thumbnail Studio" description="Design platform-sized thumbnails and covers with text, subtitles and branding. Uploaded only where each platform's API supports it." />
      <Suspense><ThumbnailStudio /></Suspense>
    </>
  );
}
