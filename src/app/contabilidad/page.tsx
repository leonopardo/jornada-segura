import { ensurePragmas } from "@/lib/db";
import { listPayments, toPaymentRowDTO } from "@/lib/accounting/query";
import { AccountingView } from "./accounting-view";

export default async function AccountingPage() {
  await ensurePragmas();
  const rows = await listPayments({});
  return <AccountingView initial={rows.map(toPaymentRowDTO)} />;
}
