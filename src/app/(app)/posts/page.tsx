import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { PostList } from "@/components/posts/post-list";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

export const metadata = { title: "Published posts" };

export default function Page() {
  return (
    <>
      <PageHeader title="Published posts" description="Everything that went out, what's scheduled, and anything that needs your attention." actions={<Button asChild variant="secondary"><Link href="/calendar"><CalendarDays /> Calendar</Link></Button>} />
      <Suspense>
        <PostList defaultView="published" views={[{ value: "published", label: "Published" }, { value: "scheduled", label: "Scheduled" }, { value: "attention", label: "Needs attention" }, { value: "all", label: "All" }]} />
      </Suspense>
    </>
  );
}
