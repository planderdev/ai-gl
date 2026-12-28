import Link from "next/link";
import PageHead from "@/components/PageHead";
import BookingTabs from "@/components/BookingTabs";
import { listTrips, summarizeTrips, totalTrips, TRIP_STATUS_CHIP, TRIP_STATUS_LABEL, type Trip, type TripSummary } from "@/lib/trips/service";
import { hrefOf, monthLabel, oneOf } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const EXPORT_URL = "/api/cms/bookings/export"; // 파일 내려받기라 <a> 로 건다
const BASES = [["booked", "예약일별", "예약을 받은 날"], ["depart", "출발일별", "출발하는 날"], ["cancel", "취소일별", "취소한 날"]] as const;
type Basis = (typeof BASES)[number][0];
const dateOf = (t: Trip, basis: Basis) => (basis === "booked" ? t.bookedAt : basis === "depart" ? t.departDate : t.cancelDate);

function Table({ title, hint, first, rows, total, basis, label }: { title: string; hint: string; first: string; rows: TripSummary[]; total: TripSummary; basis: Basis; label?: (k: string) => string }) {
  const cancelOnly = basis === "cancel";
  const max = Math.max(1, ...rows.map((g) => (cancelOnly ? g.cancelSale : g.sale)));
  const line = (g: TripSummary, name: string, bold = false) => (
    <tr key={name} className={bold ? "bg-[var(--admin-surface-muted)] font-bold" : ""}>
      <td className="whitespace-nowrap font-bold text-[var(--admin-text-strong)]">{name}</td>
      {!cancelOnly && <><td className="num">{g.count}</td><td className="num">{g.people}</td>
        <td className="num whitespace-nowrap font-semibold text-[var(--admin-text-strong)]">{krw(g.sale)}{!bold && <span className="mt-1 block h-1 rounded bg-[var(--admin-surface-muted)]"><span className="block h-1 rounded bg-[var(--admin-primary)]" style={{ width: `${Math.max(2, (g.sale / max) * 100)}%` }} /></span>}</td>
        <td className="num">{krw(g.paid)}</td><td className={`num ${g.receivable > 0 ? "text-[var(--admin-danger)]" : ""}`}>{krw(g.receivable)}</td></>}
      <td className="num">{g.cancelCount}</td><td className="num">{krw(g.cancelSale)}</td>
      {cancelOnly ? <td className="num">{krw(g.refund)}</td> : <td className="num">{g.count + g.cancelCount ? `${((g.cancelCount / (g.count + g.cancelCount)) * 100).toFixed(0)}%` : "-"}</td>}
    </tr>
  );
  return (
    <section className="admin-card">
      <div className="admin-card__head"><h2>{title}</h2><span className="admin-card__desc">{hint}</span></div>
      <div className="admin-card__body admin-card__body--flush overflow-x-auto">
        <table className="admin-table">
          <thead><tr><th>{first}</th>{!cancelOnly && <><th className="num">예약 건</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">입금액</th><th className="num">미수금</th></>}<th className="num">취소 건</th><th className="num">취소 금액</th><th className="num">{cancelOnly ? "환불액" : "취소율"}</th></tr></thead>
          <tbody>
            {rows.map((g) => line(g, label ? label(g.key) : g.key))}
            {rows.length > 1 && line(total, "합계", true)}
            {!rows.length && <tr><td colSpan={9} className="py-8 text-center text-[var(--admin-text-muted)]">해당하는 예약이 없습니다.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 예약관리 › 실적 현황: 예약일·출발일·취소일 기준 월별 실적과 지역·접수 경로·상품별 합계 */
export default async function BookingPerformancePage({ searchParams }: PageProps<"/mng/bookings/performance">) {
  const sp = await searchParams;
  const basis = oneOf(sp.basis, ["booked", "depart", "cancel"] as const, "booked");
  const all = await listTrips();
  const pool = (basis === "cancel" ? all.filter((t) => t.status === "cancelled") : all).filter((t) => dateOf(t, basis));
  const years = [...new Set(pool.map((t) => dateOf(t, basis).slice(0, 4)))].sort().reverse();
  const thisYear = todayKst().slice(0, 4);
  const year = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? sp.year : years.includes(thisYear) ? thisYear : (years[0] ?? thisYear);
  const list = pool.filter((t) => dateOf(t, basis).startsWith(year));
  const total = totalTrips(list);
  const href = (q: { basis?: string; year?: string }) => hrefOf("/mng/bookings/performance", { basis: (q.basis ?? basis) === "booked" ? undefined : (q.basis ?? basis), year: q.year ?? year });
  const meta = BASES.find(([k]) => k === basis)!;
  const recent = [...list].sort((a, b) => dateOf(b, basis).localeCompare(dateOf(a, basis))).slice(0, 200);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="실적 현황"
        desc={`${meta[2]}을 기준으로 ${year}년 실적을 월·지역·접수 경로·상품별로 묶었습니다. 판매금액·인원은 취소 건을 빼고 세며, 취소는 따로 칸을 두었습니다.`}
        stats={basis === "cancel"
          ? [{ label: "취소", value: `${total.cancelCount}건` }, { label: "취소 금액", value: krw(total.cancelSale) }, { label: "환불액", value: krw(total.refund) }]
          : [{ label: "예약(취소 제외)", value: `${total.count}건 · ${total.people}명` }, { label: "판매금액", value: krw(total.sale) }, { label: "입금액", value: krw(total.paid) }, { label: "미수금", value: krw(total.receivable) }, { label: "취소", value: `${total.cancelCount}건` }]}
        actions={<BookingTabs current="performance" />}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-[var(--admin-text-muted)]">기준</span>
        {BASES.map(([k, l]) => <Link key={k} href={href({ basis: k, year: "" })} aria-current={basis === k ? "true" : undefined} className={`admin-chip ${basis === k ? "" : "admin-chip--gray"}`}>{l}</Link>)}
        <span className="ml-3 text-sm text-[var(--admin-text-muted)]">연도</span>
        {years.map((y) => <Link key={y} href={href({ year: y })} className={`admin-chip ${year === y ? "" : "admin-chip--gray"}`}>{y}년</Link>)}
        {!years.length && <span className="text-sm text-[var(--admin-text-soft)]">자료 없음</span>}
        <a href={EXPORT_URL} className="admin-btn admin-btn--light ml-auto"><i className="ri-file-excel-2-line" /> 예약 엑셀</a>
      </div>
      <Table title="월별" hint={`${meta[2]}이 속한 달`} first="월" rows={summarizeTrips(list, (t) => dateOf(t, basis).slice(0, 7))} total={total} basis={basis} label={monthLabel} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Table title="지역별" hint="여행상품의 지역" first="지역" rows={summarizeTrips(list, (t) => t.region || "미지정")} total={total} basis={basis} />
        <Table title="접수 경로별" hint="예약이 들어온 곳" first="접수 경로" rows={summarizeTrips(list, (t) => t.channel)} total={total} basis={basis} />
      </div>
      <Table title="상품별" hint="판매금액 많은 순 · 위 20개" first="상품" rows={summarizeTrips(list, (t) => t.productName || "상품명 없음").sort((a, b) => (basis === "cancel" ? b.cancelSale - a.cancelSale : b.sale - a.sale)).slice(0, 20)} total={total} basis={basis} />
      <section className="admin-card">
        <div className="admin-card__head"><h2>내역</h2><span className="admin-card__desc">최근 순 · {recent.length < list.length ? `${list.length}건 중 ${recent.length}건` : `${list.length}건`}</span></div>
        <div className="admin-card__body admin-card__body--flush max-h-[60vh] overflow-auto">
          <table className="admin-table">
            <thead className="sticky top-0 z-10"><tr><th>{meta[1].replace("별", "")}</th><th>상태</th><th>예약번호</th><th>상품 · 예약자</th><th>출발일</th><th className="num">인원</th><th className="num">판매금액</th><th>접수 경로</th></tr></thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.key}>
                  <td className="whitespace-nowrap tabular-nums">{dateOf(t, basis).slice(2)}</td>
                  <td className="whitespace-nowrap"><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span></td>
                  <td className="whitespace-nowrap"><Link href={t.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link></td>
                  <td className="min-w-56 max-w-96"><span className="block truncate" title={t.productName}>{t.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{t.customerName}{t.region ? ` · ${t.region}` : ""}</span></td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.departDate ? t.departDate.slice(2) : "-"}</td>
                  <td className="num">{t.people}</td><td className="num">{krw(t.saleAmount)}</td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{t.channel}</td>
                </tr>
              ))}
              {!recent.length && <tr><td colSpan={8} className="py-8 text-center text-[var(--admin-text-muted)]">해당하는 예약이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
