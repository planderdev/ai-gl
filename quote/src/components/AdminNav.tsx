"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Permission } from "@/lib/auth/roles";

/**
 * 관리자 메뉴. 여행사 업무가 흘러가는 순서(상품 → 상담·예약(정산 포함) → 고객 → 회계 → 인사 → 부가정보 → 사이트)로 묶는다.
 * 그 순서를 거래별로 한 화면에 놓은 것이 ‘운영 흐름’(`/mng/flow`)이다 — 묶음의 순서를 바꾸면 운영 흐름의 단계 순서(`ops/flow.ts`)와 어긋나지 않는지 함께 본다.
 * 정산은 따로 묶지 않고 상담/예약 안에 둔다 — 예약 한 건 안에 그 정산이 들어 있다(`/mng/bookings/[key]`).
 * 한 화면은 한 묶음에만 둔다(같은 주소를 두 곳에 넣으면 두 묶음이 함께 펼쳐진다).
 */
type Child = { label: string; href: string; external?: boolean; newTab?: boolean; perm?: Permission; under?: string }; // perm 이 있으면 그 일이 열려 있는 계정에게만 보인다(화면도 서버에서 막는다). under = 메뉴에 없는 아래 화면(예약 한 건 · 예약 문서)이 열렸을 때도 이 줄을 켜는 주소 앞머리
type Section = { section: string }; // 묶음 안의 작은 제목
type Group = { key: string; label: string; icon: string; href?: string; children?: (Child | Section)[] };
const isSection = (c: Child | Section): c is Section => "section" in c;
const MENU: Group[] = [
  { key: "dashboard", label: "대시보드", icon: "ri-dashboard-line", href: "/mng" },
  // 운영 흐름: 상품 등록 → 예약 문의 → 견적서 → 결제 → 수배 → 확정서 · 일정표 → 정산서. 거래마다 지금 있는 단계와 다음 할 일을 한 화면에서 본다
  { key: "flow", label: "운영 흐름", icon: "ri-flow-chart", href: "/mng/flow" },
  // 업무 에이전트: 문의마다 지금 할 일(브리핑)과 AI 채팅. 묶음에 넣지 않고 대시보드 바로 아래에 둔다(하루를 여기서 시작한다)
  { key: "agent", label: "업무 에이전트", icon: "ri-compass-3-line", href: "/mng/agent" },
  // 상품 = 여행상품 기준 구조(국가 › 지역 › 상품군 › 여행상품)와, 여행상품이 쓰는 원가표(호텔 · 골프장 · 차량 · 항공 — 종류별 화면, 2026-12-28 사용자 지시)
  { key: "product", label: "상품/행사", icon: "ri-golf-ball-line", children: [
    { section: "상품" },
    { label: "상품 구조 · 여행상품", href: "/mng/products" }, { label: "새 여행상품 만들기", href: "/mng/products/new" }, { label: "여행상품 엑셀 가져오기", href: "/mng/products/new#import" }, { label: "입력표 빈 양식 받기", href: "/api/input-template", external: true },
    { label: "전체 여행상품 다운로드", href: "/api/export", external: true },
    // 상품 코드를 만드는 기초데이터: 국가 → 지역 → 호텔 → 골프장 → 이동(차량) 순서로 등록한다(2026-12-08 회의). 호텔 · 골프장 · 차량의 등록은 아래 원가표 화면(종류별)
    { section: "기초데이터" },
    { label: "기초데이터 · 상품 코드", href: "/mng/products/codes" }, { label: "국가 관리", href: "/mng/cms/taxonomy-countries" }, { label: "지역 관리", href: "/mng/cms/taxonomy-regions" },
    { section: "원가표" },
    { label: "호텔 원가표", href: "/mng/masters/hotels" }, { label: "골프장 원가표", href: "/mng/masters/golf" }, { label: "차량 원가표", href: "/mng/masters/vehicles" }, { label: "항공 원가표", href: "/mng/fares" },
    { label: "환율 · 마진 · 공휴일", href: "/mng/masters/settings" }, { label: "요금표 변환기", href: "/mng/masters/convert" }, { label: "차량 요금표(MK택시)", href: "/mng/vehicles" },
  ] },
  // 문의(상담) → 예약 → 수배 → 정산 → 입금·미수 → 실적
  { key: "booking", label: "상담/예약", icon: "ri-calendar-check-line", children: [
    { section: "상담" },
    { label: "문의관리", href: "/mng/inquiries" }, { label: "현지 현금 수취", href: "/mng/inquiries/local-cash", perm: "localfee.view" },
    { section: "예약" },
    { label: "예약 목록", href: "/mng/cms/bookings" }, { label: "예약 등록", href: "/mng/cms/bookings/new" }, { label: "예약 현황", href: "/mng/bookings/status", under: "/mng/bookings" }, { label: "예약 캘린더", href: "/mng/cms/bookings/calendar" },
    { section: "수배" },
    { label: "라운딩 · 숙박 현황", href: "/mng/bookings/rounds" }, { label: "여권 정보 보관 현황", href: "/mng/inquiries/passports" },
    // 예약(행사)별 판매·입금과 호텔·골프장·차량·식비·항공 지급을 맞추는 정산 — 예약 화면 안에서도 같은 정산을 연다
    { section: "정산" },
    { label: "정산 현황", href: "/mng/settlements" }, { label: "수지계산서", href: "/mng/settlements/statement", perm: "profit.view" }, { label: "수익 현황", href: "/mng/settlements/report", perm: "profit.view" },
    { section: "입금 · 미수" },
    { label: "입금 현황", href: "/mng/settlements/receipts" }, { label: "환불 현황", href: "/mng/settlements/refunds" }, { label: "미수 현황", href: "/mng/settlements/receivables" },
    { section: "실적" },
    { label: "실적 현황", href: "/mng/bookings/performance" },
  ] },
  { key: "customer", label: "고객", icon: "ri-user-3-line", children: [{ label: "고객 목록", href: "/mng/cms/customers" }, { label: "고객 등록", href: "/mng/cms/customers/new" }, { label: "고객 분석", href: "/mng/customers/analysis" }, { label: "회원 목록", href: "/mng/cms/members" }] },
  // 거래처에 보낼 돈(결의 → 결재 → 지급)과 통장에 들어온 돈
  { key: "accounting", label: "회계", icon: "ri-bank-line", children: [{ label: "지출결의서", href: "/mng/expenses" }, { label: "은행 입금", href: "/mng/deposits" }, { label: "지급 내역", href: "/mng/settlements/payables" }, { label: "거래처별 지급 현황", href: "/mng/partners/ledger" }] },
  { key: "hr", label: "인사", icon: "ri-team-line", children: [{ label: "직원", href: "/mng/cms/staff" }, { label: "부서", href: "/mng/cms/departments" }] },
  // 정산·결의서·대시보드가 읽어 쓰는 기준 자료
  { key: "base", label: "부가정보", icon: "ri-database-2-line", children: [{ label: "사내 공지", href: "/mng/cms/staff-notices" }, { label: "안내 문구 템플릿", href: "/mng/cms/message-templates" }, { label: "거래처", href: "/mng/cms/partners" }, { label: "교통편", href: "/mng/cms/carriers" }, { label: "유류할증료", href: "/mng/cms/fuel-surcharges" }, { label: "로그인 이력", href: "/mng/logs/logins", perm: "logs.view" }] },
  // 고객이 보는 사이트(SGL)와 캐디스 사이트에 올리는 상품·이벤트·콘텐츠
  { key: "site", label: "사이트관리", icon: "ri-global-line", children: [
    { section: "고객 사이트" },
    { label: "고객 사이트 열기", href: "/", external: true, newTab: true }, { label: "고객 사이트 설정", href: "/mng/cms/settings/sgl" }, { label: "홈 주제 구역", href: "/mng/cms/sgl-sections" }, { label: "포스터 상품", href: "/mng/cms/sgl-posters" },
    { section: "사이트 상품" },
    { label: "전체 상품", href: "/mng/cms/products" }, { label: "골프장 등록", href: "/mng/cms/products/new?type=golf_course" }, { label: "패키지 등록", href: "/mng/cms/products/new?type=travel_package" },
    { label: "호텔 관리", href: "/mng/cms/hotels" }, { label: "테마 관리", href: "/mng/cms/taxonomy-themes" }, { label: "배지 관리", href: "/mng/cms/taxonomy-badges" },
    { section: "이벤트 · VIP" },
    { label: "이벤트 목록", href: "/mng/cms/events" }, { label: "이벤트 등록", href: "/mng/cms/events/new" }, { label: "VIP 가입 신청", href: "/mng/cms/vip-applications" }, { label: "VIP 혜택 공개", href: "/mng/cms/vip-benefits" }, { label: "VIP 랜딩페이지", href: "/sgl-vip", external: true, newTab: true },
    { section: "콘텐츠" },
    { label: "공지사항", href: "/mng/cms/notices" }, { label: "FAQ", href: "/mng/cms/faqs" }, { label: "배너관리", href: "/mng/cms/banners" },
  ] },
  { key: "setting", label: "설정", icon: "ri-settings-3-line", children: [{ label: "기본 설정", href: "/mng/cms/settings/general" }, { label: "결제 설정", href: "/mng/cms/settings/payment" }, { label: "취소/환불 설정", href: "/mng/cms/settings/cancellation" }, { label: "회계 설정", href: "/mng/cms/settings/accounting" }, { label: "상품 코드 설정", href: "/mng/cms/settings/product-code" }, { label: "알림 설정", href: "/mng/cms/settings/notify" }, { label: "에이전트 설정", href: "/mng/cms/settings/agent" }, { label: "API 설정", href: "/mng/cms/settings/api" }, { label: "계정 권한", href: "/mng/accounts", perm: "access.manage" }] }, // 계정 권한 = 담당자 계정마다 기능을 열어 주는 화면(지정된 관리자만)
  { key: "help", label: "도움말", icon: "ri-book-open-line", children: [{ label: "사용 가이드", href: "/mng/guide" }, { label: "기능소개서", href: "/mng/features" }] }, // 기능소개서 = 지금 제공하는 기능을 업무 영역별로 정리한 문서
];

/**
 * allowed = 이 계정에 열려 있는 일(`allowedPerms(actor)` — 역할 + 관리자가 열어 준 기능, 관리자 지정 전에는 `named` 인 일이 빠진다).
 * 서버가 계산해 넘긴다. 여기서 역할로 다시 계산하지 않는다(열어 준 기능이 메뉴에서 빠진다).
 */
export default function AdminNav({ allowed }: { allowed: readonly Permission[] }) {
  const path = usePathname();
  const isCur = (href: string) => {
    const p = href.split(/[?#]/)[0];
    if (p === "/mng") return path === "/mng"; // 대시보드는 /mng 로 시작하는 다른 화면에서 켜지지 않게 정확히 맞을 때만
    if (href.includes("?") || href.includes("#")) return false;
    if (/\/new$/.test(p)) return path === p;
    return path === p || path.startsWith(p + "/");
  };
  /** 지금 주소에 가장 길게 맞는 메뉴 한 줄. 주소가 겹쳐도(/settlements 와 /settlements/receipts) 그 줄이 든 묶음 하나만 펼친다 */
  const cur = MENU.flatMap((g) => (g.children ?? []).filter((c): c is Child => !isSection(c) && !c.external)
    .map((c) => ({ group: g.key, href: c.href, score: isCur(c.href) ? c.href.length : c.under && path.startsWith(c.under + "/") ? c.under.length : 0 })))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score)[0];
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <nav className="admin-nav" aria-label="관리자 메뉴">
      {MENU.map((m) => {
        if (!m.children) return (
          <div key={m.key} className={`admin-nav__group ${isCur(m.href!) ? "is-current" : ""}`}>
            <Link href={m.href!} className={`admin-nav__single ${isCur(m.href!) ? "is-current" : ""}`}><i className={m.icon} aria-hidden /> <span>{m.label}</span></Link>
          </div>
        );
        const hasCur = cur?.group === m.key;
        const isOpen = open[m.key] ?? hasCur;
        // 권한으로 가린 뒤, 아래에 메뉴가 하나도 남지 않은 작은 제목은 뺀다
        const visible = m.children.filter((c) => isSection(c) || !c.perm || allowed.includes(c.perm));
        const items = visible.filter((c, i) => !isSection(c) || (i + 1 < visible.length && !isSection(visible[i + 1])));
        return (
          <div key={m.key} className={`admin-nav__group ${isOpen ? "is-open" : ""} ${hasCur ? "is-current" : ""}`}>
            <button type="button" className="admin-nav__parent" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [m.key]: !isOpen })}>
              <span className="admin-nav__parent-left"><i className={m.icon} aria-hidden /> <span>{m.label}</span></span>
              <i className="ri-arrow-down-s-line admin-nav__arrow" aria-hidden />
            </button>
            <div className="admin-nav__children">
              {items.map((c) => isSection(c)
                ? <div key={`s-${c.section}`} className="admin-nav__section admin-nav__section--sub">{c.section}</div>
                : c.external
                  ? <a key={c.href} href={c.href} target={c.newTab ? "_blank" : undefined} className="admin-nav__child">{c.label} <i className={`${c.newTab ? "ri-external-link-line" : "ri-download-2-line"} ml-auto text-sm opacity-60`} /></a>
                  : <Link key={c.href} href={c.href} className={`admin-nav__child ${c.href === cur?.href ? "is-current" : ""}`}>{c.label}</Link>)}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
