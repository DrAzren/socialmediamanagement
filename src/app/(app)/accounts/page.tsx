import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Accounts } from "@/components/accounts/accounts";

export const metadata = { title: "Social Accounts" };

export default function Page() {
  return (
    <>
      <PageHeader title="Social accounts" description="Connect accounts through each platform's official OAuth. Tokens are encrypted at rest; passwords are never stored." />
      <Suspense><Accounts /></Suspense>
    </>
  );
}
