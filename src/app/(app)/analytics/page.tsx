import { PageHeader } from "@/components/shared/page-header";
import { Analytics } from "@/components/analytics/analytics";

export const metadata = { title: "Analytics" };

export default function Page() {
  return (
    <>
      <PageHeader title="Analytics" description="Posting frequency, platform performance and engagement – only metrics the platforms actually report." />
      <Analytics />
    </>
  );
}
