import { PageHeader } from "@/components/shared/page-header";
import { SettingsPage } from "@/components/settings/settings";

export const metadata = { title: "Settings" };

export default function Page() {
  return (
    <>
      <PageHeader title="Settings" description="Brand, defaults, spending limits, writing styles, integrations and security." />
      <SettingsPage />
    </>
  );
}
