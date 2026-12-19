import Link from "next/link";
import { PenSquare } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { ContentCalendar } from "@/components/calendar/calendar";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Content calendar" };

export default function Page() {
  return (
    <>
      <PageHeader title="Content calendar" description="Plan, drag to reschedule and quick-create posts. All times in Malaysia (Asia/Kuala_Lumpur)." actions={<Button asChild variant="primary"><Link href="/create"><PenSquare /> Create post</Link></Button>} />
      <ContentCalendar />
    </>
  );
}
