import { Suspense } from "react";
import Link from "next/link";
import { PenSquare, Repeat2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { PostList } from "@/components/posts/post-list";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Drafts" };

export default function Page() {
  return (
    <>
      <PageHeader title="Drafts" description="Work in progress and repurposed variations waiting for your approval." actions={<><Button asChild variant="secondary"><Link href="/repurpose"><Repeat2 /> Repurpose</Link></Button><Button asChild variant="primary"><Link href="/create"><PenSquare /> New post</Link></Button></>} />
      <Suspense><PostList defaultView="drafts" views={[{ value: "drafts", label: "Drafts" }]} /></Suspense>
    </>
  );
}
