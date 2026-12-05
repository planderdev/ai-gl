import Link from "next/link";

/** 정산관리 화면을 오가는 탭 */
const TABS = [
  { key: "list", label: "정산 현황", href: "/settlements", icon: "ri-file-list-3-line" },
  { key: "payables", label: "지급 내역", href: "/settlements/payables", icon: "ri-bank-card-line" },
  { key: "receipts", label: "입금 현황", href: "/settlements/receipts", icon: "ri-download-2-line" },
  { key: "receivables", label: "미수 현황", href: "/settlements/receivables", icon: "ri-error-warning-line" },
  { key: "refunds", label: "환불 현황", href: "/settlements/refunds", icon: "ri-refund-2-line" },
  { key: "statement", label: "수지계산서", href: "/settlements/statement", icon: "ri-table-line" },
  { key: "report", label: "수익 현황", href: "/settlements/report", icon: "ri-bar-chart-box-line" },
] as const;
export default function SettlementTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="flex max-w-[640px] flex-wrap justify-end gap-1.5" aria-label="정산관리 화면">
      {TABS.map((t) => <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined} className={`admin-btn admin-btn--xs ${t.key === current ? "admin-btn--primary" : "admin-btn--light"}`}><i className={t.icon} /> {t.label}</Link>)}
    </nav>
  );
}
