import Link from "next/link";
import PageHead from "@/components/PageHead";
import MonthlyDepartChart from "@/components/MonthlyDepartChart";
import { productGroups, products, quoteProduct } from "@/lib/products/service";
import { fareRequests, fares } from "@/lib/fares/service";
import { golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { golfPlanLabel } from "@/lib/pricing/engine";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { listInquiries } from "@/lib/inquiries/service";
import { CHANNEL_LABEL, PHASE_CHIP, isOpenInquiry, isWon, phaseText, viewOf } from "@/lib/inquiries/parse";
import { listSettlements, syncPaidBookings } from "@/lib/settlements/service";
import { sumOf } from "@/lib/settlements/calc";
import { listTrips, TRIP_STATUS_CHIP, TRIP_STATUS_LABEL } from "@/lib/trips/service";
import AgentBriefCard from "@/components/AgentBriefCard";
import OpsFlowCard from "@/components/OpsFlowCard";
import { bookedBetween, monthlyDepartures, todayMoves, todoList } from "@/lib/trips/dashboard";
import { listVouchers } from "@/lib/expenses/service";
import { listDeposits } from "@/lib/deposits/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { dayLabel, hrefOf, md, monthEnd, monthStart, shiftDays } from "@/lib/period";

export const dynamic = "force-dynamic";

/** 읽지 못한 자료의 자리 표시 */
const NA = "-", NO_READ = "읽지 못했습니다";

/** 대시보드 = 종합 예약 현황: 운영 흐름 띠 · 월별 출발 · 예약 인원 · 공지 · 오늘의 할 일 · 최근 문의와 예약 */
export default async function Dashboard({ searchParams }: PageProps<"/mng">) {
  const sp = await searchParams;
  const today = todayKst();
  /**
   * 읽지 못한 자료는 null 로 두고 그 카드만 비운다 — 한 곳이 실패해도 첫 화면 전체가 멈추지 않는다.
   * 0 으로 보이면 안 되는 숫자(오늘의 할 일 · 카드의 건수)는 ‘읽지 못했습니다’로 적고, 무엇을 읽지 못했는지 화면 위에 알린다.
   */
  const failed: string[] = [];
  const safe = <T,>(label: string, p: Promise<T>): Promise<T | null> => p.catch((e) => { console.error(`[dashboard] ${label} 자료를 읽지 못했습니다`, e); if (!failed.includes(label)) failed.push(label); return null; });
  const cms = (id: string, label: string) => safe(label, listItems(collectionById(id)!));
  // 미수 현황 · 정산 목록과 같은 순서로 센다: 결제된 예약을 정산으로 맞춘 뒤 읽는다(‘오늘의 할 일’의 미수 건수가 미수 현황 목록과 같아지게)
  await syncPaidBookings().catch(() => null);
  const [sheets, fareList, reqList, hotelList, golfList, vehicleList, groupList, cmsProducts, cmsBookings, cmsCustomers, cmsEvents, noticeList, inquiryList, settlementList, tripList, voucherList, depositList] = await Promise.all([
    safe("여행상품", products().list()), safe("항공 운임", fares().list()), safe("크롤링 요청", fareRequests().list()), safe("호텔", hotels().list()), safe("골프장", golfCourses().list()), safe("차량 규칙", vehicleRules().list()), safe("상품군", productGroups().list()),
    cms("products", "상품"), cms("bookings", "예약"), cms("customers", "고객"), cms("events", "이벤트"), cms("staff-notices", "사내 공지"),
    safe("문의", listInquiries()), safe("정산", listSettlements()), safe("예약 현황", listTrips()), safe("지출결의서", listVouchers()), safe("은행 입금", listDeposits()),
  ]);
  const list = sheets ?? [], allFares = fareList ?? [], groups = groupList ?? [];
  const groupName = new Map(groups.map((x) => [x.id, x.name]));
  const quotes = (await Promise.all(list.map((p) => safe("여행상품 계산", quoteProduct(p.id))))).filter((q): q is NonNullable<typeof q> => !!q);
  const pending = (reqList ?? []).filter((r) => r.status === "pending" || r.status === "in_progress");
  const inquiries = inquiryList ?? [], settlements = settlementList ?? [], trips = tripList ?? [], staffNotices = noticeList ?? [];
  const settled = sumOf("전체", settlements);
  // 오늘의 할 일: 건수와 주소를 한 함수에서 만든다(센 조건 = 눌러서 열리는 목록의 조건). 예약을 읽지 못했으면 예약에서 세는 줄도 읽지 못한 것으로 둔다
  const todos = todoList({ today, trips: cmsBookings ? tripList : null, inquiries: inquiryList, settlements: settlementList, vouchers: voucherList, deposits: depositList });
  const live = trips.filter((t) => t.status !== "cancelled");
  // 월별 출발 현황(그 해 1~12월) · 예약 현황(예약일 기준)
  const thisYear = today.slice(0, 4);
  const year = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? sp.year : thisYear;
  const points = monthlyDepartures(trips, year);
  const monthHrefs = points.map((m) => hrefOf("/mng/bookings/status", { from: `${m.ym}-01`, to: monthEnd(`${m.ym}-01`), status: "active" }));
  const yearHref = (y: number) => (String(y) === thisYear ? "/mng" : `/mng?year=${y}`);
  const booked = [
    { label: "오늘 예약", ...bookedBetween(trips, today, today), href: hrefOf("/mng/bookings/status", { basis: "booked", from: today, to: today, status: "active" }) },
    { label: "이번 달 예약", ...bookedBetween(trips, monthStart(today), monthEnd(today)), href: hrefOf("/mng/bookings/status", { basis: "booked", from: monthStart(today), to: monthEnd(today), status: "active" }) },
    { label: "올해 예약", ...bookedBetween(trips, `${thisYear}-01-01`, `${thisYear}-12-31`), href: hrefOf("/mng/bookings/status", { basis: "booked", from: `${thisYear}-01-01`, to: `${thisYear}-12-31`, status: "active" }) },
  ];
  const moves = todayMoves(trips, today);
  const thisMonthDepart = live.filter((t) => t.departDate.startsWith(today.slice(0, 7)));
  const receivableAll = live.reduce((a, t) => a + Math.max(0, t.receivable), 0);
  const recentInquiries = inquiries.map((x) => viewOf(x, today)).sort((a, b) => (b.receivedDate || "").localeCompare(a.receivedDate || "") || b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const recentTrips = trips.filter((t) => t.bookedAt).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || b.code.localeCompare(a.code)).slice(0, 6);
  const notices = staffNotices.filter((x) => x.status === "published" && (!x.until || String(x.until) >= today)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""))).slice(0, 5);
  const cmsCards = [
    { label: "상품", value: cmsProducts?.length ?? NA, sub: cmsProducts ? `공개 ${cmsProducts.filter((x) => x.status === "publish").length}` : NO_READ, href: "/mng/cms/products", icon: "ri-golf-ball-line" },
    { label: "문의", value: inquiryList?.length ?? NA, sub: inquiryList ? `확정 전 ${inquiryList.filter(isOpenInquiry).length} · 출발 확정 ${inquiryList.filter(isWon).length}` : NO_READ, href: "/mng/inquiries", icon: "ri-customer-service-2-line" },
    { label: "예약", value: cmsBookings?.length ?? NA, sub: cmsBookings ? `확정 ${cmsBookings.filter((x) => x.status === "confirmed").length} · 대기 ${cmsBookings.filter((x) => x.status === "pending").length}` : NO_READ, href: "/mng/cms/bookings", icon: "ri-calendar-check-line" },
    { label: "정산", value: settlementList?.length ?? NA, sub: settlementList ? `정산중 ${settlements.filter((x) => !x.confirmed && !x.closed).length} · 미수 ${Math.round(settled.receivable / 10000).toLocaleString()}만 · 미지급 ${Math.round(settled.unpaid / 10000).toLocaleString()}만` : NO_READ, href: "/mng/settlements", icon: "ri-calculator-line" },
    { label: "고객", value: cmsCustomers?.length ?? NA, sub: cmsCustomers ? `VIP ${cmsCustomers.filter((x) => x.grade === "vip").length}` : NO_READ, href: "/mng/cms/customers", icon: "ri-user-3-line" },
    { label: "이벤트", value: cmsEvents?.length ?? NA, sub: cmsEvents ? `공개 ${cmsEvents.filter((x) => x.status === "publish").length}` : NO_READ, href: "/mng/cms/events", icon: "ri-megaphone-line" },
  ];
  const missing = quotes.reduce((a, q) => a + q.missing.length, 0);
  const latest = allFares.map((f) => f.capturedAt).sort().at(-1);
  return (
    <>
      <PageHead
        crumb="대시보드"
        title="종합 예약 현황"
        desc="운영 흐름(상품 등록 → 문의 → 견적서 → 결제 → 수배 → 확정서 · 일정표 → 정산서)의 단계별 건수와 월별 출발 · 예약 인원, 공지, 오늘 챙길 일, 새로 들어온 문의와 예약을 첫 화면에서 봅니다. 숫자와 줄을 누르면 그 화면으로 갑니다."
        stats={[
          { label: "오늘 예약", value: `${booked[0].people}명 · ${booked[0].count}건` },
          { label: "이번 달 예약", value: `${booked[1].people}명 · ${booked[1].count}건` },
          { label: "올해 예약", value: `${booked[2].people.toLocaleString()}명 · ${booked[2].count.toLocaleString()}건` },
          { label: "이번 달 출발", value: `${thisMonthDepart.reduce((a, t) => a + t.people, 0)}명 · ${thisMonthDepart.length}건` },
          { label: "남은 미수금", value: krw(receivableAll) },
        ]}
        actions={<><Link href="/mng/flow" className="admin-btn admin-btn--primary"><i className="ri-flow-chart" /> 운영 흐름</Link><Link href="/mng/cms/bookings/new" className="admin-btn admin-btn--light"><i className="ri-add-line" /> 예약 등록</Link><Link href="/mng/inquiries" className="admin-btn admin-btn--light"><i className="ri-customer-service-2-line" /> 문의관리</Link><Link href="/mng/products/new" className="admin-btn admin-btn--light"><i className="ri-golf-ball-line" /> 새 여행상품</Link></>}
      />
      {failed.length > 0 && <p role="status" className="rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-4 py-3 text-sm text-[var(--admin-text-muted)]"><i className="ri-error-warning-line mr-1 text-[var(--admin-warning)]" aria-hidden />지금 읽지 못한 자료가 있습니다: <b className="text-[var(--admin-text-strong)]">{failed.join(" · ")}</b>. 그 자료에서 나오는 숫자와 표는 비어 있습니다. 잠시 뒤 새로 고쳐 보세요.</p>}
      {/* 운영 흐름 띠: 상품 등록부터 정산서까지 단계별 건수(화면이 뜬 뒤에 건수만 따로 읽는다) */}
      <OpsFlowCard />
      {/* 업무 에이전트의 브리핑: 화면이 뜬 뒤에 따로 읽는다(문의 진행 기록을 모두 읽는 일이라 첫 화면을 늦추지 않게) */}
      <AgentBriefCard />
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="admin-card xl:col-span-2">
          <div className="admin-card__head">
            <div><h2>월별 출발 현황</h2><p className="admin-card__desc">{year}년 1~12월 출발 예약 · 취소 제외 · 달을 누르면 그 달 예약 현황</p></div>
            <div className="flex items-center gap-1.5">
              <Link href={yearHref(Number(year) - 1)} className="admin-btn admin-btn--light admin-btn--xs" aria-label="이전 해"><i className="ri-arrow-left-s-line" /></Link>
              <b className="min-w-14 text-center text-sm tabular-nums text-[var(--admin-text-strong)]">{year}년</b>
              <Link href={yearHref(Number(year) + 1)} className="admin-btn admin-btn--light admin-btn--xs" aria-label="다음 해"><i className="ri-arrow-right-s-line" /></Link>
              {year !== thisYear && <Link href="/mng" className="admin-btn admin-btn--light admin-btn--xs">올해</Link>}
              <Link href="/mng/bookings/performance?basis=depart" className="admin-btn admin-btn--light admin-btn--xs">실적 현황</Link>
            </div>
          </div>
          <div className="admin-card__body"><MonthlyDepartChart points={points} thisMonth={today.slice(0, 7)} hrefs={monthHrefs} /></div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>예약 현황</h2><p className="admin-card__desc">예약일 기준 인원 · 취소 제외</p></div><Link href="/mng/bookings/status?basis=booked" className="admin-btn admin-btn--light admin-btn--xs">예약 현황</Link></div>
          <div className="admin-card__body !py-2">
            {booked.map((b) => (
              <Link key={b.label} href={b.href} className="flex items-baseline justify-between gap-3 border-b border-[var(--admin-border-soft)] py-3.5 last:border-b-0 hover:opacity-80">
                <span className="text-sm font-bold text-[var(--admin-text-muted)]">{b.label}</span>
                <span className="whitespace-nowrap text-right"><b className="text-3xl font-extrabold tabular-nums tracking-tight text-[var(--admin-text-strong)]">{b.people.toLocaleString()}</b><span className="ml-1 text-sm font-bold text-[var(--admin-text-strong)]">명</span><span className="ml-2 text-xs tabular-nums text-[var(--admin-text-soft)]">{b.count.toLocaleString()}건</span></span>
              </Link>
            ))}
            <div className="mt-2 grid grid-cols-3 gap-2 pb-2 text-center">
              {[{ label: "오늘 출발", v: moves.depart, href: hrefOf("/mng/bookings/status", { from: today, to: today, status: "active" }) }, { label: "오늘 귀국", v: moves.back, href: hrefOf("/mng/bookings/status", { from: shiftDays(today, -14), to: today, status: "active" }) }, { label: "여행 중", v: moves.away, href: hrefOf("/mng/bookings/status", { from: shiftDays(today, -14), to: today, status: "active" }) }].map((x) => (
                <Link key={x.label} href={x.href} className="rounded-xl bg-[var(--admin-surface-muted)] px-2 py-2.5 hover:opacity-80">
                  <span className="block text-xs font-bold text-[var(--admin-text-muted)]">{x.label}</span>
                  <span className="block text-base font-extrabold tabular-nums text-[var(--admin-text-strong)]">{x.v.count}건</span>
                  <span className="block text-[11px] tabular-nums text-[var(--admin-text-soft)]">{x.v.people}명</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>공지사항</h2><p className="admin-card__desc">직원끼리 보는 사내 공지</p></div><Link href="/mng/cms/staff-notices" className="admin-btn admin-btn--light admin-btn--xs">전체 · 등록</Link></div>
          <div className="admin-card__body !p-2">
            {notices.map((x) => (
              <Link key={x.id} href={`/mng/cms/staff-notices/${encodeURIComponent(x.id)}`} className="block rounded-lg px-2.5 py-2 hover:bg-[var(--admin-surface-muted)]">
                <span className="flex items-center gap-1.5 text-sm">{!!x.pinned && <i className="ri-pushpin-2-fill text-[var(--admin-primary)]" aria-label="상단 고정" />}{!!x.category && <span className={`admin-chip ${x.category === "긴급" ? "admin-chip--danger" : "admin-chip--gray"}`}>{String(x.category)}</span>}<b className="min-w-0 truncate text-[var(--admin-text-strong)]">{String(x.title ?? "")}</b></span>
                <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--admin-text-muted)]">{String(x.body ?? "").slice(0, 140)}</span>
                <span className="mt-0.5 block text-xs text-[var(--admin-text-soft)]">{String(x.author ?? "")}{x.author ? " · " : ""}{String(x.updated_at ?? "").slice(0, 10)}</span>
              </Link>
            ))}
            {!notices.length && <p className="px-2.5 py-6 text-center text-sm text-[var(--admin-text-muted)]">게시 중인 공지가 없습니다. 부가정보 › 사내 공지에서 등록하면 여기에 나옵니다.</p>}
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>오늘의 할 일</h2><p className="admin-card__desc">{today} 기준 · 누르면 그 화면으로 갑니다</p></div></div>
          <div className="admin-card__body !p-2">
            {todos.filter((x) => x.n !== 0).map((x) => (
              <Link key={x.key} href={x.href} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-[var(--admin-surface-muted)]">
                <i className={`${x.icon} text-base ${x.n === null ? "text-[var(--admin-text-soft)]" : "text-[var(--admin-primary)]"}`} aria-hidden /><span className="min-w-0 flex-1 truncate">{x.label}</span>{x.n === null ? <span className="text-xs text-[var(--admin-text-soft)]">{NO_READ}</span> : <b className="tabular-nums text-[var(--admin-text-strong)]">{x.n}{x.unit}</b>}<i className="ri-arrow-right-s-line text-[var(--admin-text-soft)]" aria-hidden />
              </Link>
            ))}
            {todos.every((x) => x.n === 0) && <p className="px-2.5 py-6 text-center text-sm text-[var(--admin-text-muted)]">지금 처리할 일이 없습니다.</p>}
          </div>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>최근 문의</h2><p className="admin-card__desc">인스타 · 카카오 채널 · 직판 · 홈페이지 상담</p></div><Link href="/mng/inquiries" className="admin-btn admin-btn--light admin-btn--xs">문의관리</Link></div>
          <div className="admin-card__body admin-card__body--flush overflow-x-auto">
            <table className="admin-table">
              <thead><tr><th>접수일</th><th>채널</th><th>고객</th><th>문의 내용</th><th>상태</th></tr></thead>
              <tbody>
                {recentInquiries.map((x) => (
                  <tr key={x.id}>
                    <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{x.receivedDate ? md(x.receivedDate) : "-"}</td>
                    <td className="whitespace-nowrap"><span className="admin-chip admin-chip--gray">{CHANNEL_LABEL[x.channel]}</span></td>
                    <td className="whitespace-nowrap font-semibold text-[var(--admin-text-strong)]">{x.name}</td>
                    <td className="max-w-72"><span className="block truncate" title={x.productText || x.route || x.message || ""}>{x.productText || x.route || x.message || "-"}</span>{!!x.departText && <span className="block truncate text-xs text-[var(--admin-text-soft)]">출발 {x.departText}</span>}</td>
                    <td className="whitespace-nowrap"><span className={PHASE_CHIP[x.phase]}>{phaseText(x)}</span></td>
                  </tr>
                ))}
                {!recentInquiries.length && <tr><td colSpan={5} className="py-8 text-center text-[var(--admin-text-muted)]">아직 문의가 없습니다. 문의관리에서 등록하거나 엑셀을 올리면 여기에 나옵니다.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>최근 예약</h2><p className="admin-card__desc">관리자 등록 · 고객 사이트 예약</p></div><Link href="/mng/cms/bookings" className="admin-btn admin-btn--light admin-btn--xs">예약 목록</Link></div>
          <div className="admin-card__body admin-card__body--flush overflow-x-auto">
            <table className="admin-table">
              <thead><tr><th>예약일</th><th>상태</th><th>상품 · 예약자</th><th className="num">인원</th><th>출발</th></tr></thead>
              <tbody>
                {recentTrips.map((t) => (
                  <tr key={t.key} className={t.status === "cancelled" ? "opacity-60" : ""}>
                    <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{md(t.bookedAt)}</td>
                    <td className="whitespace-nowrap"><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span></td>
                    <td className="max-w-72"><Link href={t.href} className="block truncate font-semibold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" title={t.productName}>{t.productName || "(상품명 없음)"}</Link><span className="block truncate text-xs text-[var(--admin-text-soft)]">{t.customerName}{t.channel ? ` · ${t.channel}` : ""}</span></td>
                    <td className="num">{t.people}</td>
                    <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.departDate ? dayLabel(t.departDate) : "미정"}</td>
                  </tr>
                ))}
                {!recentTrips.length && <tr><td colSpan={5} className="py-8 text-center text-[var(--admin-text-muted)]">아직 예약이 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
        {cmsCards.map((c) => (
          <Link key={c.label} href={c.href} className="admin-card flex items-start gap-3 p-5 transition hover:-translate-y-0.5">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--admin-primary-soft)] text-xl text-[var(--admin-primary)]"><i className={c.icon} /></span>
            <span className="min-w-0"><span className="block text-[13px] font-bold text-[var(--admin-text-muted)]">{c.label}</span><span className="block text-2xl font-extrabold tracking-tight text-[var(--admin-text-strong)]">{c.value}</span><span className="block text-xs text-[var(--admin-text-soft)]">{c.sub}</span></span>
          </Link>
        ))}
      </div>
      <section className="admin-card">
        <div className="admin-card__head"><div><h2>상품 · 여행상품</h2><p className="admin-card__desc">상품군 {groupList ? `${groups.length}개` : NA} · 여행상품 {sheets ? `${list.length}장` : NA} · 항공 운임 {fareList ? `${allFares.length.toLocaleString()}건` : NA}(미수집 {missing}) · 호텔 {hotelList?.length ?? NA} · 골프장 {golfList?.length ?? NA} · 차량 규칙 {vehicleList?.length ?? NA}. 이름을 누르면 날짜별 요금표를 편집할 수 있습니다.</p></div><div className="flex gap-1.5"><a href="/api/export" className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-file-excel-2-line" /> 전체 여행상품</a><Link href="/mng/products" className="admin-btn admin-btn--light admin-btn--xs">상품 구조 보기</Link></div></div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th>여행상품</th><th>지역 › 상품군</th><th>일정</th><th>골프</th><th>출발 기간</th><th className="num">행</th><th className="num">운임 미수집</th><th className="num">환율</th><th></th></tr></thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.product.id}>
                  <td><Link href={`/mng/products/${q.product.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{q.product.name}</Link></td>
                  <td className="text-[var(--admin-text-muted)]">{q.product.region} › {groupName.get(q.product.groupId ?? "") ?? "미분류"}</td>
                  <td className="text-[var(--admin-text-muted)]">{q.product.nights}박{q.product.nights + 1}일 · {q.product.outbound.flightNo}/{q.product.inbound.flightNo}</td>
                  <td>{golfPlanLabel(q.product.golfPlan)}</td>
                  <td className="text-[var(--admin-text-muted)]">{q.product.dateFrom} ~ {q.product.dateTo}</td>
                  <td className="num">{q.rows.length}</td>
                  <td className="num">{q.product.saleType === "land" ? <span className="admin-chip admin-chip--gray">현지착</span> : q.missing.length ? <span className="admin-chip admin-chip--warning">{q.missing.length}건</span> : <span className="admin-chip admin-chip--success">완료</span>}</td>
                  <td className="num">{q.product.exchangeRate}</td>
                  <td className="num"><a className="admin-btn admin-btn--light admin-btn--xs" href={`/api/products/${q.product.id}/export`}><i className="ri-download-2-line" /> .xlsx</a></td>
                </tr>
              ))}
              {!sheets && <tr><td colSpan={9} className="py-8 text-center text-[var(--admin-text-muted)]">여행상품을 읽지 못했습니다. 잠시 뒤 새로 고쳐 보세요.</td></tr>}
              {!!sheets && !list.length && <tr><td colSpan={9} className="py-8 text-center text-[var(--admin-text-muted)]">상품이 없습니다. 기존 여행상품 엑셀을 <Link href="/mng/products/new" className="underline">가져오거나</Link> 새 상품을 만드세요.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="admin-card">
        <div className="admin-card__head"><div><h2>크롤링 요청 현황</h2><p className="admin-card__desc">최근 운임 수집 {latest ? latest.slice(0, 16).replace("T", " ") + " (UTC)" : "없음"}</p></div><Link href="/mng/fares" className="admin-btn admin-btn--light admin-btn--xs">항공 운임</Link></div>
        <div className="admin-card__body">
          {!reqList ? <p className="text-sm text-[var(--admin-text-muted)]">크롤링 요청을 읽지 못했습니다. 잠시 뒤 새로 고쳐 보세요.</p> : pending.length ? (
            <ul className="space-y-2 text-sm">{pending.map((r) => (<li key={r.id} className="flex flex-wrap items-center gap-3"><span className={`admin-chip ${r.status === "pending" ? "admin-chip--warning" : ""}`}>{r.status}</span><span className="font-semibold">{r.flights.map((f) => f.flightNo).join(", ")}</span><span className="text-[var(--admin-text-muted)]">{r.from} ~ {r.to}</span><span className="text-[var(--admin-text-soft)]">{r.note}</span></li>))}</ul>
          ) : <p className="text-sm text-[var(--admin-text-muted)]">대기 중인 요청이 없습니다. 상품 화면의 “운임 크롤링 요청” 또는 항공 운임 화면의 “지금 수집”을 사용하세요.</p>}
        </div>
      </section>
    </>
  );
}
