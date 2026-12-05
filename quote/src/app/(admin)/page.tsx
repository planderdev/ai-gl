import Link from "next/link";
import PageHead from "@/components/PageHead";
import { productGroups, products, quoteProduct } from "@/lib/products/service";
import { fareRequests, fares } from "@/lib/fares/service";
import { golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { golfPlanLabel } from "@/lib/pricing/engine";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { listInquiries } from "@/lib/inquiries/service";
import { listSettlements } from "@/lib/settlements/service";
import { payablesOf, sumOf } from "@/lib/settlements/calc";
import { listTrips } from "@/lib/trips/service";
import { listVouchers } from "@/lib/expenses/service";
import { depositState, listDeposits } from "@/lib/deposits/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { hrefOf, monthLabel, shiftDays } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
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
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + i, 1)); return d.toISOString().slice(0, 7); });
  const byMonth = months.map((ym) => { const l = live.filter((t) => t.departDate.startsWith(ym)); return { ym, count: l.length, people: l.reduce((a, t) => a + t.people, 0), sale: l.reduce((a, t) => a + t.saleAmount, 0), receivable: l.reduce((a, t) => a + Math.max(0, t.receivable), 0) }; });
  const maxPeople = Math.max(1, ...byMonth.map((m) => m.people));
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
        title="AIGL 대시보드"
        desc="숙박·골프·차량·항공 원가와 마진을 날짜별로 계산해 원가표 엑셀을 만듭니다. 상품은 지역 › 상품군 › 원가표로 묶이고, 항공 운임은 항공사 크롤러가 채웁니다."
        stats={[
          { label: "상품군 / 원가표", value: `${groups.length} / ${list.length}` },
          { label: "항공 운임 보유", value: allFares.length.toLocaleString() },
          { label: "운임 미수집", value: missing },
          { label: "크롤링 대기", value: pending.length },
          { label: "호텔 / 골프장 / 차량", value: `${h.length} / ${g.length} / ${v.length}` },
        ]}
        actions={<><Link href="/products/new" className="admin-btn admin-btn--primary"><i className="ri-add-line" /> 새 원가표</Link><a href="/api/export" className="admin-btn admin-btn--light"><i className="ri-file-excel-2-line" /> 전체 원가표</a></>}
      />
      <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
        {cmsCards.map((c) => (
          <Link key={c.label} href={c.href} className="admin-card flex items-start gap-3 p-5 transition hover:-translate-y-0.5">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--admin-primary-soft)] text-xl text-[var(--admin-primary)]"><i className={c.icon} /></span>
            <span className="min-w-0"><span className="block text-[13px] font-bold text-[var(--admin-text-muted)]">{c.label}</span><span className="block text-2xl font-extrabold tracking-tight text-[var(--admin-text-strong)]">{c.value}</span><span className="block text-xs text-[var(--admin-text-soft)]">{c.sub}</span></span>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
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
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>월별 출발 현황</h2><p className="admin-card__desc">이번 달부터 6개월 · 취소 제외</p></div><Link href="/bookings/performance?basis=depart" className="admin-btn admin-btn--light admin-btn--xs">실적 현황</Link></div>
          <div className="admin-card__body space-y-2.5">
            {byMonth.map((m) => (
              <Link key={m.ym} href={hrefOf("/bookings/status", { from: `${m.ym}-01`, to: `${m.ym}-31`, status: "active" })} className="block text-sm hover:opacity-80">
                <span className="flex items-baseline justify-between gap-2"><b className="text-[var(--admin-text-strong)]">{monthLabel(m.ym)}</b><span className="tabular-nums text-[var(--admin-text-muted)]">{m.count}건 · {m.people}명 · {krw(Math.round(m.sale / 10000))}만{m.receivable > 0 ? ` · 미수 ${krw(Math.round(m.receivable / 10000))}만` : ""}</span></span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[var(--admin-surface-muted)]"><span className="block h-full rounded-full bg-[var(--admin-primary)]" style={{ width: `${Math.round((m.people / maxPeople) * 100)}%` }} /></span>
              </Link>
            ))}
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card__head"><div><h2>사내 공지</h2><p className="admin-card__desc">직원끼리 보는 공지</p></div><Link href="/cms/staff-notices" className="admin-btn admin-btn--light admin-btn--xs">전체 · 등록</Link></div>
          <div className="admin-card__body !p-2">
            {notices.map((x) => (
              <Link key={x.id} href={`/cms/staff-notices/${encodeURIComponent(x.id)}`} className="block rounded-lg px-2.5 py-2 hover:bg-[var(--admin-surface-muted)]">
                <span className="flex items-center gap-1.5 text-sm">{!!x.pinned && <i className="ri-pushpin-2-fill text-[var(--admin-primary)]" aria-label="상단 고정" />}{!!x.category && <span className={`admin-chip ${x.category === "긴급" ? "admin-chip--danger" : "admin-chip--gray"}`}>{String(x.category)}</span>}<b className="min-w-0 truncate text-[var(--admin-text-strong)]">{String(x.title ?? "")}</b></span>
                <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--admin-text-muted)]">{String(x.body ?? "").slice(0, 140)}</span>
                <span className="mt-0.5 block text-xs text-[var(--admin-text-soft)]">{String(x.author ?? "")}{x.author ? " · " : ""}{String(x.updated_at ?? "").slice(0, 10)}</span>
              </Link>
            ))}
            {!notices.length && <p className="px-2.5 py-6 text-center text-sm text-[var(--admin-text-muted)]">게시 중인 공지가 없습니다. 기준정보 › 사내 공지에서 등록하면 여기에 나옵니다.</p>}
          </div>
        </section>
      </div>
      <section className="admin-card">
        <div className="admin-card__head"><div><h2>상품 · 원가표</h2><p className="admin-card__desc">상품군(엑셀 파일) 아래 원가표(시트)가 달립니다. 이름을 누르면 날짜별 요금표를 편집할 수 있습니다.</p></div><Link href="/products" className="admin-btn admin-btn--light admin-btn--xs">상품 구조 보기</Link></div>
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
