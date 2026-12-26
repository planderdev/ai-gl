import Link from "next/link";
import { currentActor } from "@/lib/auth/access";
import { canActor, type Permission } from "@/lib/auth/roles";

/** 정산관리 화면을 오가는 탭(서버 컴포넌트). perm 이 있는 탭은 그 일이 열려 있는 계정에게만 보인다 */
const TABS: readonly { key: string; label: string; href: string; icon: string; perm?: Permission }[] = [
  { key: "list", label: "정산 현황", href: "/mng/settlements", icon: "ri-file-list-3-line" },
  { key: "payables", label: "지급 내역", href: "/mng/settlements/payables", icon: "ri-bank-card-line" },
  { key: "receipts", label: "입금 현황", href: "/mng/settlements/receipts", icon: "ri-download-2-line" },
  { key: "receivables", label: "미수 현황", href: "/mng/settlements/receivables", icon: "ri-error-warning-line" },
  { key: "refunds", label: "환불 현황", href: "/mng/settlements/refunds", icon: "ri-refund-2-line" },
  { key: "statement", label: "수지계산서", href: "/mng/settlements/statement", icon: "ri-table-line", perm: "profit.view" },
  { key: "report", label: "수익 현황", href: "/mng/settlements/report", icon: "ri-bar-chart-box-line", perm: "profit.view" },
];
export default async function SettlementTabs({ current }: { current: "list" | "payables" | "receipts" | "receivables" | "refunds" | "statement" | "report" }) {
  const actor = await currentActor();
  return (
    <nav className="flex max-w-[640px] flex-wrap justify-end gap-1.5" aria-label="정산관리 화면">
      {TABS.filter((t) => !t.perm || canActor(actor, t.perm)).map((t) => <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined} className={`admin-btn admin-btn--xs ${t.key === current ? "admin-btn--primary" : "admin-btn--light"}`}><i className={t.icon} /> {t.label}</Link>)}
    </nav>
  );
}
