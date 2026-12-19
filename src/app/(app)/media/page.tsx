import { PageHeader } from "@/components/shared/page-header";
import { MediaLibrary } from "@/components/media/media-library";

export const metadata = { title: "Media library" };

export default function Page() {
  return (
    <>
      <PageHeader title="Media library" description="All your videos, images, posters, thumbnails and AI-generated assets in one place." />
      <MediaLibrary />
    </>
  );
}
