import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth/session";
import { listOutstandingMaster } from "@/lib/services/outstanding-service";
import { OutstandingClient } from "./outstanding-client";

export const metadata = {
  title: "Outstanding Master — Bullion",
};

export default async function OutstandingPage() {
  await requireUser();
  const result = await listOutstandingMaster();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outstanding Master"
        subtitle="Gold, silver, and cash party balances. A minus figure is a debit."
      />
      <OutstandingClient initialRows={result.rows} />
    </div>
  );
}
