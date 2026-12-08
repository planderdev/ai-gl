import Link from "next/link";

/** 예약관리 화면을 오가는 탭 */
const TABS = [
  { key: "list", label: "예약 목록", href: "/mng/cms/bookings", icon: "ri-file-list-3-line" },
  { key: "status", label: "예약 현황", href: "/mng/bookings/status", icon: "ri-table-line" },
  { key: "rounds", label: "라운딩·숙박", href: "/mng/bookings/rounds", icon: "ri-flag-2-line" },
  { key: "performance", label: "실적 현황", href: "/mng/bookings/performance", icon: "ri-bar-chart-box-line" },
  { key: "calendar", label: "캘린더", href: "/mng/cms/bookings/calendar", icon: "ri-calendar-line" },
] as const;
export default function BookingTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="flex flex-wrap gap-1.5" aria-label="예약관리 화면">
      {TABS.map((t) => <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined} className={`admin-btn ${t.key === current ? "admin-btn--primary" : "admin-btn--light"}`}><i className={t.icon} /> {t.label}</Link>)}
    </nav>
  );
}
