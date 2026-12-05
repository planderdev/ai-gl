"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { can, type Permission, type Role } from "@/lib/auth/roles";

/** 캐디스 Admin(admin/includes/menu-data.php)의 메뉴 + 원가표 기준 상품관리 */
type Child = { label: string; href: string; external?: boolean; newTab?: boolean; perm?: Permission }; // perm 이 있으면 그 권한이 있는 역할에게만 보인다(화면도 서버에서 막는다)
type Group = { key: string; label: string; icon: string; href?: string; children?: Child[] };
const MENU: Group[] = [
  { key: "dashboard", label: "대시보드", icon: "ri-dashboard-line", href: "/" },
  { key: "guide", label: "사용 가이드", icon: "ri-book-open-line", href: "/guide" },
  { key: "features", label: "기능소개서", icon: "ri-file-list-2-line", href: "/features" }, // 지금 제공하는 기능을 업무 영역별로 정리한 문서
  // 상품관리 = 원가표 기준 구조(국가 › 지역 › 상품군 › 원가표)와 그 단가·운임
  { key: "product", label: "상품관리", icon: "ri-golf-ball-line", children: [
    { label: "상품 구조 · 원가표", href: "/products" }, { label: "새 원가표 만들기", href: "/products/new" }, { label: "원가표 엑셀 가져오기", href: "/products/new#import" }, { label: "입력표 빈 양식 받기", href: "/api/input-template", external: true },
    { label: "호텔·골프장·차량 단가", href: "/masters" }, { label: "항공 운임·크롤러", href: "/fares" }, { label: "차량 요금표(MK택시)", href: "/vehicles" },
    { label: "전체 원가표 다운로드", href: "/api/export", external: true },
  ] },
  // 캐디스 사이트(admin/)에 노출하는 상품·분류
  { key: "site", label: "사이트 상품", icon: "ri-store-2-line", children: [
    { label: "전체 상품", href: "/cms/products" }, { label: "골프장 등록", href: "/cms/products/new?type=golf_course" }, { label: "패키지 등록", href: "/cms/products/new?type=travel_package" },
    { label: "호텔 관리", href: "/cms/hotels" }, { label: "국가 관리", href: "/cms/taxonomy-countries" }, { label: "지역 관리", href: "/cms/taxonomy-regions" }, { label: "테마 관리", href: "/cms/taxonomy-themes" }, { label: "배지 관리", href: "/cms/taxonomy-badges" },
  ] },
  { key: "event", label: "이벤트관리", icon: "ri-megaphone-line", children: [{ label: "이벤트 목록", href: "/cms/events" }, { label: "이벤트 등록", href: "/cms/events/new" }, { label: "VIP 사전신청", href: "/cms/vip-applications" }, { label: "VIP 혜택 공개", href: "/cms/vip-benefits" }, { label: "VIP 랜딩페이지", href: "/sgl-vip", external: true, newTab: true }] },
  // 인스타·카카오 채널·직판·홈페이지 상담 폼으로 들어온 문의와 상담 경과
  { key: "inquiry", label: "문의관리", icon: "ri-customer-service-2-line", href: "/inquiries" },
  { key: "booking", label: "예약관리", icon: "ri-calendar-check-line", children: [
    { label: "예약 목록", href: "/cms/bookings" }, { label: "예약 현황", href: "/bookings/status" }, { label: "예약 캘린더", href: "/cms/bookings/calendar" }, { label: "라운딩 · 숙박 현황", href: "/bookings/rounds" }, { label: "실적 현황", href: "/bookings/performance" },
    { label: "예약 등록", href: "/cms/bookings/new" }, { label: "고객 사이트", href: "/sgl", external: true, newTab: true },
  ] },
  // 예약(행사)별 판매·입금과 호텔·골프장·차량·식비·항공 지급을 맞추는 정산
  { key: "settlement", label: "정산관리", icon: "ri-calculator-line", children: [
    { label: "정산 현황", href: "/settlements" }, { label: "지급 내역", href: "/settlements/payables" }, { label: "입금 현황", href: "/settlements/receipts" }, { label: "미수 현황", href: "/settlements/receivables" }, { label: "환불 현황", href: "/settlements/refunds" },
    { label: "수지계산서", href: "/settlements/statement", perm: "profit.view" }, { label: "수익 현황", href: "/settlements/report", perm: "profit.view" },
  ] },
  // 거래처에 보낼 돈(결의 → 결재 → 지급)과 통장에 들어온 돈
  { key: "accounting", label: "회계관리", icon: "ri-bank-line", children: [{ label: "지출결의서", href: "/expenses" }, { label: "은행 입금", href: "/deposits" }, { label: "거래처별 지급 현황", href: "/partners/ledger" }] },
  { key: "customer", label: "고객관리", icon: "ri-user-3-line", children: [{ label: "고객 목록", href: "/cms/customers" }, { label: "고객 분석", href: "/customers/analysis" }, { label: "고객 등록", href: "/cms/customers/new" }] },
  { key: "content", label: "콘텐츠관리", icon: "ri-file-list-3-line", children: [{ label: "공지사항", href: "/cms/notices" }, { label: "FAQ", href: "/cms/faqs" }, { label: "배너관리", href: "/cms/banners" }] },
  // 정산·결의서·대시보드가 읽어 쓰는 기준 자료
  { key: "base", label: "기준정보", icon: "ri-database-2-line", children: [{ label: "거래처", href: "/cms/partners" }, { label: "부서", href: "/cms/departments" }, { label: "직원", href: "/cms/staff" }, { label: "사내 공지", href: "/cms/staff-notices" }, { label: "안내 문구 템플릿", href: "/cms/message-templates" }, { label: "로그인 이력", href: "/logs/logins", perm: "logs.view" }] },
  { key: "setting", label: "설정", icon: "ri-settings-3-line", children: [{ label: "기본 설정", href: "/cms/settings/general" }, { label: "결제 설정", href: "/cms/settings/payment" }, { label: "취소/환불 설정", href: "/cms/settings/cancellation" }, { label: "고객 사이트", href: "/cms/settings/sgl" }, { label: "API 설정", href: "/cms/settings/api" }] },
];

export default function AdminNav({ role }: { role: Role }) {
  const path = usePathname();
  const isCur = (href: string) => {
    const p = href.split(/[?#]/)[0];
    if (p === "/") return path === "/";
    if (href.includes("?") || href.includes("#")) return false;
    if (/\/new$/.test(p)) return path === p;
    return path === p || path.startsWith(p + "/");
  };
  const groupCur = (g: Group) => (g.children ?? []).some((c) => !c.external && (isCur(c.href) || path === c.href.split(/[?#]/)[0] || path.startsWith(c.href.split(/[?#]/)[0] + "/")));
  /** 같은 묶음 안에서 주소가 겹치면(/settlements 와 /settlements/payables) 가장 길게 맞는 항목만 현재로 표시한다 */
  const curChild = (g: Group) => (g.children ?? []).filter((c) => !c.external && isCur(c.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <nav className="admin-nav" aria-label="관리자 메뉴">
      {MENU.map((m) => {
        if (!m.children) return (
          <div key={m.key} className={`admin-nav__group ${isCur(m.href!) ? "is-current" : ""}`}>
            <Link href={m.href!} className={`admin-nav__single ${isCur(m.href!) ? "is-current" : ""}`}><i className={m.icon} aria-hidden /> <span>{m.label}</span></Link>
          </div>
        );
        const hasCur = groupCur(m), cur = curChild(m);
        const isOpen = open[m.key] ?? hasCur;
        return (
          <div key={m.key} className={`admin-nav__group ${isOpen ? "is-open" : ""} ${hasCur ? "is-current" : ""}`}>
            <button type="button" className="admin-nav__parent" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [m.key]: !isOpen })}>
              <span className="admin-nav__parent-left"><i className={m.icon} aria-hidden /> <span>{m.label}</span></span>
              <i className="ri-arrow-down-s-line admin-nav__arrow" aria-hidden />
            </button>
            <div className="admin-nav__children">
              {m.children.filter((c) => !c.perm || can(role, c.perm)).map((c) => c.external
                ? <a key={c.href} href={c.href} target={c.newTab ? "_blank" : undefined} className="admin-nav__child">{c.label} <i className={`${c.newTab ? "ri-external-link-line" : "ri-download-2-line"} ml-auto text-sm opacity-60`} /></a>
                : <Link key={c.href} href={c.href} className={`admin-nav__child ${c.href === cur ? "is-current" : ""}`}>{c.label}</Link>)}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
