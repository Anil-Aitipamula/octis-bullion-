import { Suspense } from "react";
import { PageHeader } from "@/frontend/components/layout/page-header";
import {
  getCashSummaryForDate,
  listCashClosings,
} from "@/backend/services/cash-closing-service";
import { requireUser } from "@/backend/auth/session";
import { CashClosingClient } from "./cash-closing-client";
import { resolveDateRange, shopCalendarDay, shopDayKey } from "@/shared/utils/dates";

export const metadata = {
  title: "Cashier Counter Closing & Reconciliation — Bullion",
};

export default async function CashClosingPage({
  searchParams,
}: {
  searchParams: Promise<{ dateFrom?: string; dateTo?: string; period?: string }>;
}) {
  const user = await requireUser();
  const dates = resolveDateRange(await searchParams);
  const todayStr = shopCalendarDay(new Date());

  const [todaySummary, recentClosings] = await Promise.all([
    getCashSummaryForDate(todayStr),
    listCashClosings(30, dates),
  ]);

  const serializedSummary = {
    closingDate: todaySummary.closingDate,
    openingBalance: todaySummary.openingBalance.toString(),
    totalCashReceived: todaySummary.totalCashReceived.toString(),
    totalCashPaid: todaySummary.totalCashPaid.toString(),
    expectedBalance: todaySummary.expectedBalance.toString(),
    paymentReceiptsCount: todaySummary.paymentReceiptsCount,
    paymentDisbursementsCount: todaySummary.paymentDisbursementsCount,
    cashSalesCount: todaySummary.cashSalesCount,
    cashPurchasesCount: todaySummary.cashPurchasesCount,
  };

  const serializedClosings = recentClosings.map((c: any) => ({
    id: c.id,
    closingDate: c.closingDate ? shopDayKey(new Date(c.closingDate)) : "",
    shift: c.shift,
    openingBalance: c.openingBalance.toString(),
    totalCashReceived: c.totalCashReceived.toString(),
    totalCashPaid: c.totalCashPaid.toString(),
    expectedBalance: c.expectedBalance.toString(),
    physicalBalance: c.physicalBalance.toString(),
    difference: c.difference.toString(),
    status: c.status,
    denominations: c.denominations,
    notes: c.notes,
    createdAt: new Date(c.createdAt).toISOString(),
    closedBy: c.closedBy
      ? {
          id: c.closedBy.id,
          name: c.closedBy.name,
          email: c.closedBy.email,
        }
      : null,
  }));

  return (
    /* Fill the scrollport under app layout padding (p-6 / lg:p-8), same idea as Stock Master density */
    <div className="flex min-h-[calc(100vh-3rem)] flex-col gap-4 lg:min-h-[calc(100vh-4rem)]">
      <div className="shrink-0 [&>div]:mb-0">
        <PageHeader
          title="Cashier Drawer Closing & Day Reconciliation"
          subtitle="End-of-day cash drawer balancing: tally physical notes (₹500, ₹200, ₹100...) against system inflows/outflows with automated variance reporting."
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-muted-foreground">
              Loading cash closing...
            </div>
          }
        >
          <CashClosingClient
            initialSummary={serializedSummary}
            initialClosings={serializedClosings}
            userRole={user.role}
            userName={user.name || "Cashier"}
          />
        </Suspense>
      </div>
    </div>
  );
}
