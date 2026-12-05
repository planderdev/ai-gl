import Link from "next/link";
import PageHead from "@/components/PageHead";
import BookingTabs from "@/components/BookingTabs";
import SelectRow from "@/components/SelectRow";
import TripDetailPanel from "@/components/TripDetailPanel";
import { listTrips, totalTrips, TRIP_STATUS_CHIP, TRIP_STATUS_LABEL, TRIP_STATUSES } from "@/lib/trips/service";
import { tripDetail } from "@/lib/trips/detail";
import { DETAIL_TABS, docHref } from "@/lib/trips/labels";
import { dayLabel, hrefOf, inPeriod, isDay, md, oneOf, periodOf, shiftDays, str } from "@/lib/period";
import { currentActor } from "@/lib/auth/access";
import { can } from "@/lib/auth/roles";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const BASES = [["depart", "출발일"], ["booked", "예약일"]] as const;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/**
 * 상담/예약 › 예약 현황: 출발일·예약일 기간으로 예약(행사)을 모아 판매·입금·미수를 본다.
 * 줄을 고르면(sel) 표 아래에 그 예약의 상세가 탭(tab)으로 열린다 — 주소로만 고르므로 새로 고쳐도 그대로다.
 */
export default async function BookingStatusPage({ searchParams }: PageProps<"/bookings/status">) {
  const sp = await searchParams;
  const today = todayKst();
  const basis = oneOf(sp.basis, ["depart", "booked"] as const, "depart");
  const p = periodOf(sp, basis === "depart" ? { from: shiftDays(today, -30), to: shiftDays(today, 120) } : { from: shiftDays(today, -90), to: today });
  const status = oneOf(sp.status, ["", "active", ...TRIP_STATUSES] as const, "");
  const q = str(sp.q).toLowerCase();
  const all = await listTrips();
  const list = all
    .filter((t) => inPeriod(basis === "depart" ? t.departDate : t.bookedAt, p))
    .filter((t) => !status || (status === "active" ? t.status !== "cancelled" : t.status === status))
    .filter((t) => !q || [t.code, t.customerName, t.productName, t.region, t.phone, t.settlementCode ?? "", t.manager].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => (basis === "depart" ? a.departDate.localeCompare(b.departDate) : b.bookedAt.localeCompare(a.bookedAt)) || a.code.localeCompare(b.code));
  const g = totalTrips(list);
  // 고른 예약의 하단 상세: 조건(기간·상태·검색)은 그대로 두고 sel · tab · cat 만 바꾼다
  const query = { basis: basis === "depart" ? undefined : basis, from: isDay(sp.from) ? sp.from : undefined, to: isDay(sp.to) ? sp.to : undefined, status: status || undefined, q: str(sp.q) || undefined };
  const tab = oneOf(sp.tab, DETAIL_TABS, "sale");
  const picked = str(sp.sel) ? list.find((t) => t.key === str(sp.sel)) : undefined;
  const keepTab = picked && tab !== "sale" ? tab : undefined; // 다른 줄을 골라도 보던 탭을 그대로 둔다
  const [detail, actor] = await Promise.all([picked ? tripDetail(picked, { arrange: tab === "arrange" }) : null, picked ? currentActor() : null]);
  const noDate = all.filter((t) => !t.departDate).length;
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="예약 현황"
        desc="예약 목록의 예약과 정산 등록으로 만든 행사를 한 표로 모았습니다. 정산이 붙은 예약은 판매금액·입금액을 정산의 값(입금 내역 합계)으로 보여 주고, 취소 건은 합계에서 뺍니다. 줄을 누르면 표 아래에 그 예약의 판매요금 · 일행 · 입금 · 지급 항목 · 일정이 탭으로 열리고, 줄 끝의 ‘확정서 · 일정표’로 고객에게 보낼 문서를 엽니다."
        stats={[
          { label: "예약(취소 제외)", value: `${g.count}건 · ${g.people}명` },
          { label: "판매금액", value: krw(g.sale) },
          { label: "입금액", value: krw(g.paid) },
          { label: "미수금", value: krw(g.receivable) },
          { label: "취소", value: `${g.cancelCount}건` },
        ]}
        actions={<BookingTabs current="status" />}
      />
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <select name="basis" defaultValue={basis} aria-label="기준일">{BASES.map(([k, l]) => <option key={k} value={k}>{l} 기준</option>)}</select>
            <input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
            <select name="status" defaultValue={status} aria-label="상태"><option value="">상태 전체</option><option value="active">취소 제외</option>{TRIP_STATUSES.map((s) => <option key={s} value={s}>{TRIP_STATUS_LABEL[s]}</option>)}</select>
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 예약번호 검색" className="w-52" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            <Link href="/bookings/status" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>
          </form>
          <span className="text-xs text-[var(--admin-text-muted)]">{list.length}건{!picked && list.length ? " · 줄을 누르면 아래에 상세가 열립니다" : ""}{noDate ? ` · 출발일 없는 예약 ${noDate}건은 예약일 기준에서만 보입니다` : ""}</span>
        </div>
        <div className={`admin-card__body admin-card__body--flush overflow-auto ${picked ? "max-h-[38vh]" : "max-h-[72vh]"}`}>
          <table className="admin-table min-w-[1380px]">
            <thead className="sticky top-0 z-10"><tr><th className="w-10"><span className="sr-only">상세</span></th><th>상태</th><th>출발 ~ 귀국</th><th>예약번호</th><th>상품 · 예약자</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">입금액</th><th className="num">미수</th><th>접수 경로</th><th>예약일</th><th>정산</th><th>문서</th></tr></thead>
            <tbody>
              {list.map((t) => { const d = t.departDate ? daysBetween(today, t.departDate) : null; const off = t.status === "cancelled", on = t.key === picked?.key; return (
                <SelectRow key={t.key} href={hrefOf("/bookings/status", { ...query, sel: t.key, tab: keepTab })} selected={on} className={off && !on ? "opacity-60" : ""}>
                  <td className="!pr-0"><Link href={hrefOf("/bookings/status", { ...query, sel: on ? undefined : t.key, tab: on ? undefined : keepTab })} scroll={false} aria-label={on ? `${t.code} 상세 닫기` : `${t.code} 상세 보기`} aria-expanded={on} title={on ? "상세 닫기" : "아래에 상세 보기"} className={`admin-btn admin-btn--xs ${on ? "admin-btn--primary" : "admin-btn--light"}`}><i className={on ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} /></Link></td>
                  <td className="whitespace-nowrap"><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span></td>
                  <td className="whitespace-nowrap tabular-nums"><span className="text-[var(--admin-text-strong)]">{t.departDate ? dayLabel(t.departDate) : "미정"}</span><span className="text-[var(--admin-text-soft)]">{t.returnDate ? ` ~ ${md(t.returnDate)}` : ""}</span>{!off && d != null && d >= 0 && d <= 30 && <span className={`admin-chip ml-1.5 !min-h-5 !px-1.5 !text-[11px] ${d <= 7 ? "admin-chip--danger" : "admin-chip--gray"}`}>{d === 0 ? "오늘" : `D-${d}`}</span>}</td>
                  <td className="whitespace-nowrap"><Link href={t.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link></td>
                  <td className="min-w-64 max-w-96"><span className="block truncate font-semibold text-[var(--admin-text-strong)]" title={t.productName}>{t.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{t.customerName}{t.region ? ` · ${t.region}` : ""}{t.manager ? ` · 담당 ${t.manager}` : ""}</span></td>
                  <td className="num">{t.people}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(t.saleAmount)}</td>
                  <td className="num">{krw(t.paidAmount)}</td>
                  <td className="num whitespace-nowrap">{off ? <span className="text-[var(--admin-text-soft)]">-</span> : t.receivable > 0 ? <b className="text-[var(--admin-danger)]">{krw(t.receivable)}</b> : t.receivable < 0 ? <span className="text-[var(--admin-warning)]">초과 {krw(-t.receivable)}</span> : t.saleAmount > 0 ? <span className="text-[var(--admin-success)]">완납</span> : "-"}</td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{t.channel}</td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.bookedAt ? t.bookedAt.slice(2) : "-"}</td>
                  <td className="whitespace-nowrap">{t.settlementId ? <Link href={`/settlements/${t.settlementId}`} className="text-[var(--admin-primary)] hover:underline">{t.settlementCode}</Link> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="whitespace-nowrap">{off ? <span className="text-[var(--admin-text-soft)]">-</span> : <span className="flex gap-1"><Link href={docHref(t.key)} className="admin-btn admin-btn--light admin-btn--xs" title="예약 확정서 열기(인쇄 · PDF)"><i className="ri-file-list-3-line" /> 확정서</Link><Link href={docHref(t.key, "itinerary")} className="admin-btn admin-btn--light admin-btn--xs" title="여행 일정표 열기(인쇄 · PDF)"><i className="ri-route-line" /> 일정표</Link></span>}</td>
                </SelectRow>
              ); })}
              {!list.length && <tr><td colSpan={13} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? "이 기간에 해당하는 예약이 없습니다. 기간이나 기준일을 바꿔 보세요." : "아직 예약이 없습니다."}</td></tr>}
            </tbody>
            {list.length > 0 && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={5} className="px-3.5 py-3 text-sm">합계 {g.count}건{g.cancelCount ? ` (취소 ${g.cancelCount}건 제외)` : ""}</td><td className="num px-3.5">{g.people}</td><td className="num px-3.5">{krw(g.sale)}</td><td className="num px-3.5">{krw(g.paid)}</td><td className="num px-3.5">{krw(g.receivable)}</td><td colSpan={4} /></tr></tfoot>}
          </table>
        </div>
      </section>
      {detail && <TripDetailPanel d={detail} tab={tab} cat={str(sp.cat)} query={query} showProfit={can(actor?.role, "profit.view")} />}
    </>
  );
}
