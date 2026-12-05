import Link from "next/link";

/** 정산관리 세 화면을 오가는 탭 */
const TABS = [
  { key: "list", label: "정산 현황", href: "/settlements", icon: "ri-file-list-3-line" },
  { key: "payables", label: "지급 내역", href: "/settlements/payables", icon: "ri-bank-card-line" },
  { key: "report", label: "수익 현황", href: "/settlements/report", icon: "ri-bar-chart-box-line" },
] as const;
export default function SettlementTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="flex flex-wrap gap-1.5" aria-label="정산관리 화면">
      {TABS.map((t) => <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined} className={`admin-btn ${t.key === current ? "admin-btn--primary" : "admin-btn--light"}`}><i className={t.icon} /> {t.label}</Link>)}
    </nav>
  );
}
