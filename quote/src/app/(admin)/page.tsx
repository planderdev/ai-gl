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
import { CHANNEL_LABEL, STATUS_LABEL, viewOf } from "@/lib/inquiries/parse";
import { listSettlements } from "@/lib/settlements/service";
import { payablesOf, sumOf } from "@/lib/settlements/calc";
import { listTrips, TRIP_STATUS_CHIP, TRIP_STATUS_LABEL } from "@/lib/trips/service";
import { bookedBetween, monthlyDepartures, todayMoves } from "@/lib/trips/dashboard";
import { listVouchers } from "@/lib/expenses/service";
import { depositState, listDeposits } from "@/lib/deposits/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { dayLabel, hrefOf, md, monthEnd, monthStart, shiftDays } from "@/lib/period";

export const dynamic = "force-dynamic";

const INQUIRY_CHIP = { new: "admin-chip admin-chip--warning", in_progress: "admin-chip", confirmed: "admin-chip admin-chip--success", closed: "admin-chip admin-chip--gray" } as const;

/** 대시보드 = 종합 예약 현황: 월별 출발 · 예약 인원 · 공지 · 오늘의 할 일 · 최근 문의와 예약 */
export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const [list, allFares, reqs, h, g, v, groups] = await Promise.all([products().list(), fares().list(), fareRequests().list(), hotels().list(), golfCourses().list(), vehicleRules().list(), productGroups().list()]);
  const groupName = new Map(groups.map((x) => [x.id, x.name]));
  const quotes = (await Promise.all(list.map((p) => quoteProduct(p.id)))).filter((q): q is NonNullable<typeof q> => !!q);
  const pending = reqs.filter((r) => r.status === "pending" || r.status === "in_progress");
  const [cmsProducts, cmsBookings, cmsCustomers, cmsEvents] = await Promise.all(["products", "bookings", "customers", "events"].map((id) => listItems(collectionById(id)!)));
  const inquiries = await listInquiries().catch(() => []);
  const settlements = await listSettlements().catch(() => []);
  const settled = sumOf("전체", settlements);
  // 오늘의 할 일 · 월별 출발 현황 · 사내 공지
  const today = todayKst();
  const [trips, vouchers, deposits, staffNotices] = await Promise.all([listTrips().catch(() => []), listVouchers().catch(() => []), listDeposits().catch(() => []), listItems(collectionById("staff-notices")!).catch(() => [])]);
  const live = trips.filter((t) => t.status !== "cancelled");
  const soon = shiftDays(today, 7), due = shiftDays(today, 14);
  const requested = payablesOf(settlements).filter((p) => p.line.payStatus === "requested");
  const todos = [
    { label: "상담 중인 문의", n: inquiries.filter((x) => x.status === "new" || x.status === "in_progress").length, unit: "건", href: "/inquiries", icon: "ri-customer-service-2-line" },
    { label: "결제를 기다리는 예약", n: trips.filter((t) => t.status === "pending").length, unit: "건", href: "/bookings/status?status=pending", icon: "ri-time-line" },
    { label: "7일 안에 출발하는 예약", n: live.filter((t) => t.departDate >= today && t.departDate <= soon).length, unit: "건", href: hrefOf("/bookings/status", { from: today, to: soon, status: "active" }), icon: "ri-flight-takeoff-line" },
    { label: "출발 14일 안인데 미수가 남은 예약", n: live.filter((t) => t.departDate >= today && t.departDate <= due && t.receivable > 0).length, unit: "건", href: hrefOf("/settlements/receivables", { from: today, to: due }), icon: "ri-error-warning-line" },
    { label: "환불할 취소 예약", n: trips.filter((t) => t.status === "cancelled" && t.refundStatus !== "done" && (t.refundStatus === "requested" || t.paidAmount > 0)).length, unit: "건", href: "/settlements/refunds?state=todo", icon: "ri-refund-2-line" },
    { label: "지급요청한 지급 항목", n: requested.length, unit: "줄", href: "/settlements/payables", icon: "ri-send-plane-line" },
    { label: "결재를 기다리는 결의서", n: vouchers.filter((v) => v.status === "submitted").length, unit: "장", href: "/expenses", icon: "ri-file-paper-2-line" },
    { label: "지급을 기다리는 결의서", n: vouchers.filter((v) => v.status === "approved").length, unit: "장", href: "/expenses", icon: "ri-bank-card-line" },
    { label: "정산과 연결할 은행 입금", n: deposits.filter((d) => ["open", "partial"].includes(depositState(d))).length, unit: "건", href: "/deposits", icon: "ri-bank-line" },
  ];
  // 월별 출발 현황(그 해 1~12월) · 예약 현황(예약일 기준)
  const thisYear = today.slice(0, 4);
  const year = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? sp.year : thisYear;
  const points = monthlyDepartures(trips, year);
  const monthHrefs = points.map((m) => hrefOf("/bookings/status", { from: `${m.ym}-01`, to: monthEnd(`${m.ym}-01`), status: "active" }));
  const yearHref = (y: number) => (String(y) === thisYear ? "/" : `/?year=${y}`);
  const booked = [
    { label: "오늘 예약", ...bookedBetween(trips, today, today), href: hrefOf("/bookings/status", { basis: "booked", from: today, to: today, status: "active" }) },
    { label: "이번 달 예약", ...bookedBetween(trips, monthStart(today), monthEnd(today)), href: hrefOf("/bookings/status", { basis: "booked", from: monthStart(today), to: monthEnd(today), status: "active" }) },
    { label: "올해 예약", ...bookedBetween(trips, `${thisYear}-01-01`, `${thisYear}-12-31`), href: hrefOf("/bookings/status", { basis: "booked", from: `${thisYear}-01-01`, to: `${thisYear}-12-31`, status: "active" }) },
  ];
  const moves = todayMoves(trips, today);
  const thisMonthDepart = live.filter((t) => t.departDate.startsWith(today.slice(0, 7)));
  const receivableAll = live.reduce((a, t) => a + Math.max(0, t.receivable), 0);
  const recentInquiries = inquiries.map((x) => viewOf(x, today)).sort((a, b) => (b.receivedDate || "").localeCompare(a.receivedDate || "") || b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const recentTrips = trips.filter((t) => t.bookedAt).sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || b.code.localeCompare(a.code)).slice(0, 6);
  const notices = staffNotices.filter((x) => x.status === "published" && (!x.until || String(x.until) >= today)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""))).slice(0, 5);
  const cmsCards = [
    { label: "상품", value: cmsProducts.length, sub: `공개 ${cmsProducts.filter((x) => x.status === "publish").length}`, href: "/cms/products", icon: "ri-golf-ball-line" },
    { label: "문의", value: inquiries.length, sub: `상담중 ${inquiries.filter((x) => x.status === "new" || x.status === "in_progress").length} · 출발 확정 ${inquiries.filter((x) => x.status === "confirmed").length}`, href: "/inquiries", icon: "ri-customer-service-2-line" },
    { label: "예약", value: cmsBookings.length, sub: `확정 ${cmsBookings.filter((x) => x.status === "confirmed").length} · 대기 ${cmsBookings.filter((x) => x.status === "pending").length}`, href: "/cms/bookings", icon: "ri-calendar-check-line" },
    { label: "정산", value: settlements.length, sub: `정산중 ${settlements.filter((x) => !x.confirmed && !x.closed).length} · 미수 ${Math.round(settled.receivable / 10000).toLocaleString()}만 · 미지급 ${Math.round(settled.unpaid / 10000).toLocaleString()}만`, href: "/settlements", icon: "ri-calculator-line" },
    { label: "고객", value: cmsCustomers.length, sub: `VIP ${cmsCustomers.filter((x) => x.grade === "vip").length}`, href: "/cms/customers", icon: "ri-user-3-line" },
    { label: "이벤트", value: cmsEvents.length, sub: `공개 ${cmsEvents.filter((x) => x.status === "publish").length}`, href: "/cms/events", icon: "ri-megaphone-line" },
  ];
  const missing = quotes.reduce((a, q) => a + q.missing.length, 0);
  const latest = allFares.map((f) => f.capturedAt).sort().at(-1);
  return (
    <>
      <PageHead
        crumb="대시보드"
        title="종합 예약 현황"
        desc="월별 출발과 예약 인원, 공지, 오늘 챙길 일, 새로 들어온 문의와 예약을 첫 화면에서 봅니다. 숫자와 줄을 누르면 그 화면으로 갑니다."
        stats={[
          { label: "오늘 예약", value: `${booked[0].people}명 · ${booked[0].count}건` },
          { label: "이번 달 예약", value: `${booked[1].people}명 · ${booked[1].count}건` },
          { label: "올해 예약", value: `${booked[2].people.toLocaleString()}명 · ${booked[2].count.toLocaleString()}건` },
          { label: "이번 달 출발", value: `${thisMonthDepart.reduce((a, t) => a + t.people, 0)}명 · ${thisMonthDepart.length}건` },
          { label: "남은 미수금", value: krw(receivableAll) },
        ]}
        actions={<><Link href="/cms/bookings/new" className="admin-btn admin-btn--primary"><i className="ri-add-line" /> 예약 등록</Link><Link href="/inquiries" className="admin-btn admin-btn--light"><i className="ri-customer-service-2-line" /> 문의관리</Link><Link href="/products/new" className="admin-btn admin-btn--light"><i className="ri-golf-ball-line" /> 새 원가표</Link></>}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="admin-card xl:col-span-2">
          <div className="admin-card__head">
            <div><h2>월별 출발 현황</h2><p className="admin-card__desc">{year}년 1~12월 출발 예약 · 취소 제외 · 달을 누르면 그 달 예약 현황</p></div>
            <div className="flex items-center gap-1.5">
              <Link href={yearHref(Number(year) - 1)} className="admin-btn admin-btn--light admin-btn--xs" aria-label="이전 해"><i className="ri-arrow-left-s-line" /></Link>
              <b className="min-w-14 text-center text-sm tabular-nums text-[var(--admin-text-strong)]">{year}년</b>
              <Link href={yearHref(Number(year) + 1)} className="admin-btn admin-btn--light admin-btn--xs" aria-label="다음 해"><i className="ri-arrow-right-s-line" /></Link>
              {year !== thisYear && <Link href="/" className="admin-btn admin-btn--light admin-btn--xs">올해</Link>}
              <Link href="/bookings/performance?basis=depart" className="admin-btn admin-btn--light admin-btn--xs">실적 현황</Link>
            </div>
          </div>
          <div className="admin-card__body"><MonthlyDepartChart points={points} thisMonth={today.slice(0, 7)} hrefs={monthHrefs} /></div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>예약 현황</h2><p className="admin-card__desc">예약일 기준 인원 · 취소 제외</p></div><Link href="/bookings/status?basis=booked" className="admin-btn admin-btn--light admin-btn--xs">예약 현황</Link></div>
          <div className="admin-card__body !py-2">
            {booked.map((b) => (
              <Link key={b.label} href={b.href} className="flex items-baseline justify-between gap-3 border-b border-[var(--admin-border-soft)] py-3.5 last:border-b-0 hover:opacity-80">
                <span className="text-sm font-bold text-[var(--admin-text-muted)]">{b.label}</span>
                <span className="whitespace-nowrap text-right"><b className="text-3xl font-extrabold tabular-nums tracking-tight text-[var(--admin-text-strong)]">{b.people.toLocaleString()}</b><span className="ml-1 text-sm font-bold text-[var(--admin-text-strong)]">명</span><span className="ml-2 text-xs tabular-nums text-[var(--admin-text-soft)]">{b.count.toLocaleString()}건</span></span>
              </Link>
            ))}
            <div className="mt-2 grid grid-cols-3 gap-2 pb-2 text-center">
              {[{ label: "오늘 출발", v: moves.depart, href: hrefOf("/bookings/status", { from: today, to: today, status: "active" }) }, { label: "오늘 귀국", v: moves.back, href: hrefOf("/bookings/status", { from: shiftDays(today, -14), to: today, status: "active" }) }, { label: "여행 중", v: moves.away, href: hrefOf("/bookings/status", { from: shiftDays(today, -14), to: today, status: "active" }) }].map((x) => (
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
          <div className="admin-card__head"><div><h2>공지사항</h2><p className="admin-card__desc">직원끼리 보는 사내 공지</p></div><Link href="/cms/staff-notices" className="admin-btn admin-btn--light admin-btn--xs">전체 · 등록</Link></div>
          <div className="admin-card__body !p-2">
            {notices.map((x) => (
              <Link key={x.id} href={`/cms/staff-notices/${encodeURIComponent(x.id)}`} className="block rounded-lg px-2.5 py-2 hover:bg-[var(--admin-surface-muted)]">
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
            {todos.filter((x) => x.n > 0).map((x) => (
              <Link key={x.label} href={x.href} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-[var(--admin-surface-muted)]">
                <i className={`${x.icon} text-base text-[var(--admin-primary)]`} aria-hidden /><span className="min-w-0 flex-1 truncate">{x.label}</span><b className="tabular-nums text-[var(--admin-text-strong)]">{x.n}{x.unit}</b><i className="ri-arrow-right-s-line text-[var(--admin-text-soft)]" aria-hidden />
              </Link>
            ))}
            {!todos.some((x) => x.n > 0) && <p className="px-2.5 py-6 text-center text-sm text-[var(--admin-text-muted)]">지금 처리할 일이 없습니다.</p>}
          </div>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>최근 문의</h2><p className="admin-card__desc">인스타 · 카카오 채널 · 직판 · 홈페이지 상담</p></div><Link href="/inquiries" className="admin-btn admin-btn--light admin-btn--xs">문의관리</Link></div>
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
                    <td className="whitespace-nowrap"><span className={INQUIRY_CHIP[x.status]}>{STATUS_LABEL[x.status]}</span></td>
                  </tr>
                ))}
                {!recentInquiries.length && <tr><td colSpan={5} className="py-8 text-center text-[var(--admin-text-muted)]">아직 문의가 없습니다. 문의관리에서 등록하거나 엑셀을 올리면 여기에 나옵니다.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>최근 예약</h2><p className="admin-card__desc">관리자 등록 · 고객 사이트 예약</p></div><Link href="/cms/bookings" className="admin-btn admin-btn--light admin-btn--xs">예약 목록</Link></div>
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
        <div className="admin-card__head"><div><h2>상품 · 원가표</h2><p className="admin-card__desc">상품군 {groups.length}개 · 원가표 {list.length}장 · 항공 운임 {allFares.length.toLocaleString()}건(미수집 {missing}) · 호텔 {h.length} · 골프장 {g.length} · 차량 규칙 {v.length}. 이름을 누르면 날짜별 요금표를 편집할 수 있습니다.</p></div><div className="flex gap-1.5"><a href="/api/export" className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-file-excel-2-line" /> 전체 원가표</a><Link href="/products" className="admin-btn admin-btn--light admin-btn--xs">상품 구조 보기</Link></div></div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th>원가표</th><th>지역 › 상품군</th><th>일정</th><th>골프</th><th>출발 기간</th><th className="num">행</th><th className="num">운임 미수집</th><th className="num">환율</th><th></th></tr></thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.product.id}>
                  <td><Link href={`/products/${q.product.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{q.product.name}</Link></td>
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
              {!list.length && <tr><td colSpan={9} className="py-8 text-center text-[var(--admin-text-muted)]">상품이 없습니다. 기존 원가표 엑셀을 <Link href="/products/new" className="underline">가져오거나</Link> 새 상품을 만드세요.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="admin-card">
        <div className="admin-card__head"><div><h2>크롤링 요청 현황</h2><p className="admin-card__desc">최근 운임 수집 {latest ? latest.slice(0, 16).replace("T", " ") + " (UTC)" : "없음"}</p></div><Link href="/fares" className="admin-btn admin-btn--light admin-btn--xs">항공 운임</Link></div>
        <div className="admin-card__body">
          {pending.length ? (
            <ul className="space-y-2 text-sm">{pending.map((r) => (<li key={r.id} className="flex flex-wrap items-center gap-3"><span className={`admin-chip ${r.status === "pending" ? "admin-chip--warning" : ""}`}>{r.status}</span><span className="font-semibold">{r.flights.map((f) => f.flightNo).join(", ")}</span><span className="text-[var(--admin-text-muted)]">{r.from} ~ {r.to}</span><span className="text-[var(--admin-text-soft)]">{r.note}</span></li>))}</ul>
          ) : <p className="text-sm text-[var(--admin-text-muted)]">대기 중인 요청이 없습니다. 상품 화면의 “운임 크롤링 요청” 또는 항공 운임 화면의 “지금 수집”을 사용하세요.</p>}
        </div>
      </section>
    </>
  );
}
