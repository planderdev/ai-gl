import Link from "next/link";
import PageHead from "@/components/PageHead";
import BookingTabs from "@/components/BookingTabs";
import SelectRow from "@/components/SelectRow";
import TripDetailPanel from "@/components/TripDetailPanel";
import { Fragment } from "react";
import { listTrips, summarizeTrips, totalTrips, TRIP_STATUS_CHIP, TRIP_STATUS_LABEL, TRIP_STATUSES } from "@/lib/trips/service";
import { tripDetail } from "@/lib/trips/detail";
import { DETAIL_TABS, PROGRESS_CHIP, docHref, progressSteps } from "@/lib/trips/labels";
import { dayLabel, hrefOf, inPeriod, isDay, md, oneOf, periodOf, shiftDays, str } from "@/lib/period";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const BASES = [["depart", "출발일"], ["booked", "예약일"]] as const;
const SORTS = [["date", "날짜순"], ["region", "지역순"]] as const;
const NO_REGION = "지역 미정";
const COLS = 14;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/**
 * 상담/예약 › 예약 현황: 출발일·예약일 기간으로 예약(행사)을 모아 판매·입금·미수를 본다.
 * 줄을 고르면(sel) 표 아래에 그 예약의 상세가 탭(tab)으로 열린다 — 주소로만 고르므로 새로 고쳐도 그대로다.
 * 지역순(sort=region)으로 보면 지역마다 소계 줄이 붙는다. ‘진행’ 칸은 문의 진행에서 만든 예약의 체크(선금 · 항공 · 현지 · 확정서 · 잔금)다.
 * 예약번호 · 정산 칸은 예약 한 건의 화면(`/mng/bookings/[key]` — 예약 정보 + 그 안의 정산)으로 간다.
 */
export default async function BookingStatusPage({ searchParams }: PageProps<"/mng/bookings/status">) {
  const sp = await searchParams;
  const today = todayKst();
  const basis = oneOf(sp.basis, ["depart", "booked"] as const, "depart");
  const p = periodOf(sp, basis === "depart" ? { from: shiftDays(today, -30), to: shiftDays(today, 120) } : { from: shiftDays(today, -90), to: today });
  const status = oneOf(sp.status, ["", "active", ...TRIP_STATUSES] as const, "");
  const q = str(sp.q).toLowerCase();
  const sort = oneOf(sp.sort, ["date", "region"] as const, "date");
  const all = await listTrips();
  const regionOf = (t: { region: string }) => t.region || NO_REGION;
  const byDate = (a: (typeof all)[number], b: (typeof all)[number]) => (basis === "depart" ? a.departDate.localeCompare(b.departDate) : b.bookedAt.localeCompare(a.bookedAt)) || a.code.localeCompare(b.code);
  const inRange = all
    .filter((t) => inPeriod(basis === "depart" ? t.departDate : t.bookedAt, p))
    .filter((t) => !status || (status === "active" ? t.status !== "cancelled" : t.status === status))
    .filter((t) => !q || [t.code, t.customerName, t.productName, t.region, t.phone, t.settlementCode ?? "", t.manager].some((v) => v.toLowerCase().includes(q)));
  // 지역 고르기의 선택지는 지역 조건을 걸기 전의 목록에서 만든다(고른 뒤에도 다른 지역으로 바꿀 수 있게)
  const regions = [...new Set(inRange.map(regionOf))].sort((a, b) => Number(a === NO_REGION) - Number(b === NO_REGION) || a.localeCompare(b, "ko"));
  const region = regions.includes(str(sp.region)) ? str(sp.region) : "";
  const list = inRange.filter((t) => !region || regionOf(t) === region)
    .sort((a, b) => (sort === "region" ? Number(regionOf(a) === NO_REGION) - Number(regionOf(b) === NO_REGION) || regionOf(a).localeCompare(regionOf(b), "ko") : 0) || byDate(a, b));
  const g = totalTrips(list);
  const regionSum = new Map(summarizeTrips(list, regionOf).map((x) => [x.key, x]));
  // 고른 예약의 하단 상세: 조건(기간·상태·검색)은 그대로 두고 sel · tab · cat 만 바꾼다
  const query = { basis: basis === "depart" ? undefined : basis, from: isDay(sp.from) ? sp.from : undefined, to: isDay(sp.to) ? sp.to : undefined, status: status || undefined, q: str(sp.q) || undefined, sort: sort === "date" ? undefined : sort, region: region || undefined };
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
        desc="예약 목록의 예약과 정산 등록으로 만든 행사를 한 표로 모았습니다. 정산이 붙은 예약은 판매금액·입금액을 정산의 값(입금 내역 합계)으로 보여 주고, 취소 건은 합계에서 뺍니다. 줄을 누르면 표 아래에 그 예약의 판매요금 · 일행 · 입금 · 지급 항목 · 일정이 탭으로 열리고, 예약번호를 누르면 그 예약의 화면(예약 정보 + 정산)이 열립니다. ‘지역순’으로 보면 지역마다 소계가 붙고, ‘진행’ 칸은 문의 진행에서 만든 예약의 선금 · 항공 · 현지 수배 · 확정서 · 잔금 체크입니다."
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
            <select name="region" defaultValue={region} aria-label="지역"><option value="">지역 전체</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>
            <select name="sort" defaultValue={sort} aria-label="정렬">{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 예약번호 검색" className="w-52" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            <Link href="/mng/bookings/status" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>
          </form>
          <span className="text-xs text-[var(--admin-text-muted)]">{list.length}건{!picked && list.length ? " · 줄을 누르면 아래에 상세가 열립니다" : ""}{noDate ? ` · 출발일 없는 예약 ${noDate}건은 예약일 기준에서만 보입니다` : ""}</span>
        </div>
        <div className={`admin-card__body admin-card__body--flush overflow-auto ${picked ? "max-h-[38vh]" : "max-h-[72vh]"}`}>
          <table className="admin-table min-w-[1580px]">
            <thead className="sticky top-0 z-10"><tr><th className="w-10"><span className="sr-only">상세</span></th><th>상태</th><th>출발 ~ 귀국</th><th>예약번호</th><th>상품 · 예약자</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">입금액</th><th className="num">미수</th><th>진행</th><th>접수 경로</th><th>예약일</th><th>정산</th><th>문서</th></tr></thead>
            <tbody>
              {list.map((t, i) => { const d = t.departDate ? daysBetween(today, t.departDate) : null; const off = t.status === "cancelled", on = t.key === picked?.key; const head = sort === "region" && (i === 0 || regionOf(list[i - 1]) !== regionOf(t)) ? regionSum.get(regionOf(t)) : undefined; return (
                <Fragment key={t.key}>
                {head && <tr className="bg-[var(--admin-surface-muted)] text-sm font-bold"><td colSpan={5} className="px-3.5 py-2"><i className="ri-map-pin-2-line text-[var(--admin-primary)]" /> {head.key} <span className="font-normal text-[var(--admin-text-muted)]">· {head.count}건{head.cancelCount ? ` (취소 ${head.cancelCount}건 제외)` : ""}</span></td><td className="num px-3.5">{head.people}</td><td className="num px-3.5">{krw(head.sale)}</td><td className="num px-3.5">{krw(head.paid)}</td><td className="num px-3.5">{krw(head.receivable)}</td><td colSpan={COLS - 9} /></tr>}
                <SelectRow href={hrefOf("/mng/bookings/status", { ...query, sel: t.key, tab: keepTab })} selected={on} className={off && !on ? "opacity-60" : ""}>
                  <td className="!pr-0"><Link href={hrefOf("/mng/bookings/status", { ...query, sel: on ? undefined : t.key, tab: on ? undefined : keepTab })} scroll={false} aria-label={on ? `${t.code} 상세 닫기` : `${t.code} 상세 보기`} aria-expanded={on} title={on ? "상세 닫기" : "아래에 상세 보기"} className={`admin-btn admin-btn--xs ${on ? "admin-btn--primary" : "admin-btn--light"}`}><i className={on ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} /></Link></td>
                  <td className="whitespace-nowrap"><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span></td>
                  <td className="whitespace-nowrap tabular-nums"><span className="text-[var(--admin-text-strong)]">{t.departDate ? dayLabel(t.departDate) : "미정"}</span><span className="text-[var(--admin-text-soft)]">{t.returnDate ? ` ~ ${md(t.returnDate)}` : ""}</span>{!off && d != null && d >= 0 && d <= 30 && <span className={`admin-chip ml-1.5 !min-h-5 !px-1.5 !text-[11px] ${d <= 7 ? "admin-chip--danger" : "admin-chip--gray"}`}>{d === 0 ? "오늘" : `D-${d}`}</span>}</td>
                  <td className="whitespace-nowrap"><Link href={t.ledgerHref} title="예약 · 정산 화면 열기" className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link></td>
                  <td className="min-w-64 max-w-96"><span className="block truncate font-semibold text-[var(--admin-text-strong)]" title={t.productName}>{t.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{t.customerName}{t.region ? ` · ${t.region}` : ""}{t.manager ? ` · 담당 ${t.manager}` : ""}</span></td>
                  <td className="num">{t.people}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(t.saleAmount)}</td>
                  <td className="num">{krw(t.paidAmount)}</td>
                  <td className="num whitespace-nowrap">{off ? <span className="text-[var(--admin-text-soft)]">-</span> : t.receivable > 0 ? <b className="text-[var(--admin-danger)]">{krw(t.receivable)}</b> : t.receivable < 0 ? <span className="text-[var(--admin-warning)]">초과 {krw(-t.receivable)}</span> : t.saleAmount > 0 ? <span className="text-[var(--admin-success)]">완납</span> : "-"}</td>
                  <td className="whitespace-nowrap">{t.progress ? <span className="flex gap-1">{progressSteps(t.progress).map((x) => <span key={x.key} title={`${x.label} ${x.text}`} className={`${PROGRESS_CHIP[x.state]} !min-h-5 !px-1.5 !text-[11px] ${x.state === "na" ? "line-through opacity-50" : ""}`}>{x.label}</span>)}</span> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{t.channel}</td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.bookedAt ? t.bookedAt.slice(2) : "-"}</td>
                  <td className="whitespace-nowrap">{t.settlementId ? <Link href={`${t.ledgerHref}#settlement`} title="이 예약의 정산 열기" className="text-[var(--admin-primary)] hover:underline">{t.settlementCode}</Link> : off ? <span className="text-[var(--admin-text-soft)]">-</span> : <Link href={`${t.ledgerHref}#settlement`} className="text-xs text-[var(--admin-text-muted)] underline">정산 시작</Link>}</td>
                  <td className="whitespace-nowrap">{off ? <span className="text-[var(--admin-text-soft)]">-</span> : <span className="flex gap-1"><Link href={docHref(t.key)} className="admin-btn admin-btn--light admin-btn--xs" title="예약 확정서 열기(인쇄 · PDF)"><i className="ri-file-list-3-line" /> 확정서</Link><Link href={docHref(t.key, "itinerary")} className="admin-btn admin-btn--light admin-btn--xs" title="여행 일정표 열기(인쇄 · PDF)"><i className="ri-route-line" /> 일정표</Link></span>}</td>
                </SelectRow>
                </Fragment>
              ); })}
              {!list.length && <tr><td colSpan={COLS} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? "이 기간에 해당하는 예약이 없습니다. 기간이나 기준일을 바꿔 보세요." : "아직 예약이 없습니다."}</td></tr>}
            </tbody>
            {list.length > 0 && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={5} className="px-3.5 py-3 text-sm">합계 {g.count}건{g.cancelCount ? ` (취소 ${g.cancelCount}건 제외)` : ""}</td><td className="num px-3.5">{g.people}</td><td className="num px-3.5">{krw(g.sale)}</td><td className="num px-3.5">{krw(g.paid)}</td><td className="num px-3.5">{krw(g.receivable)}</td><td colSpan={COLS - 9} /></tr></tfoot>}
          </table>
        </div>
      </section>
      {detail && <TripDetailPanel d={detail} tab={tab} cat={str(sp.cat)} query={query} showProfit={canActor(actor, "profit.view")} />}
    </>
  );
}
