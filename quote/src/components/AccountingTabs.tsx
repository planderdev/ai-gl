import Link from "next/link";

/** 회계관리 화면 사이를 오가는 탭 */
const TABS = [
  { id: "expenses", label: "지출결의서", href: "/mng/expenses", icon: "ri-file-paper-2-line" },
  { id: "deposits", label: "은행 입금", href: "/mng/deposits", icon: "ri-bank-line" },
  { id: "ledger", label: "거래처별 지급 현황", href: "/mng/partners/ledger", icon: "ri-building-2-line" },
] as const;
export default function AccountingTabs({ current }: { current: (typeof TABS)[number]["id"] }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {TABS.map((t) => <Link key={t.id} href={t.href} aria-current={t.id === current ? "page" : undefined} className={`admin-btn admin-btn--xs ${t.id === current ? "admin-btn--primary" : "admin-btn--light"}`}><i className={t.icon} /> {t.label}</Link>)}
    </div>
  );
}
