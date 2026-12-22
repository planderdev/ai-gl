import Link from "next/link";
import CustomerSyncButton from "@/components/CustomerSyncButton";
import PageHead from "@/components/PageHead";
import PluuugImportPanel from "@/components/PluuugImportPanel";
import { pluuugState } from "@/lib/customers/pluuug";
import { AGE_BANDS, COUNT_BUCKETS, GENDER_LABEL, ageBand, countBucket, customerStats, type CustomerStat } from "@/lib/customers/analysis";
import { TRIP_STATUS_CHIP, TRIP_STATUS_LABEL } from "@/lib/trips/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { dayLabel, hrefOf, inPeriod, isDay, oneOf, str } from "@/lib/period";

export const dynamic = "force-dynamic";

const TABS = [["count", "여행 횟수별", "ri-repeat-line"], ["product", "지역 · 상품별", "ri-map-pin-line"], ["age", "연령대별", "ri-group-line"], ["history", "여행 기록", "ri-history-line"]] as const;
type Agg = { key: string; customers: number; trips: number; people: number; sale: number; repeat: number };
const agg = (key: string, list: CustomerStat[]): Agg => ({ key, customers: list.length, trips: list.reduce((a, c) => a + c.trips, 0), people: list.reduce((a, c) => a + c.people, 0), sale: list.reduce((a, c) => a + c.sale, 0), repeat: list.filter((c) => c.trips >= 2).length });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

function AggTable({ first, rows, total, hrefFor, current }: { first: string; rows: Agg[]; total: Agg; hrefFor?: (k: string) => string; current?: string }) {
  return (
    <div className="overflow-auto">
      <table className="admin-table">
        <thead><tr><th>{first}</th><th className="num">고객 수</th><th className="num">비중</th><th className="num">여행 건수</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">고객 1명당</th><th className="num">재방문 고객</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={current === r.key ? "bg-[var(--admin-primary-soft)]" : ""}>
              <td className="font-bold text-[var(--admin-text-strong)]">{hrefFor ? <Link href={hrefFor(r.key)} className="hover:text-[var(--admin-primary)]">{r.key}</Link> : r.key}</td>
              <td className="num">{r.customers}</td><td className="num text-[var(--admin-text-muted)]">{pct(r.customers, total.customers)}</td><td className="num">{r.trips}</td><td className="num">{r.people}</td><td className="num">{krw(r.sale)}</td><td className="num">{r.customers ? krw(r.sale / r.customers) : "-"}</td><td className="num">{r.repeat ? `${r.repeat}명` : "-"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-[var(--admin-text-muted)]">아직 여행 기록이 없습니다.</td></tr>}
        </tbody>
        {rows.length > 0 && <tfoot><tr className="font-bold"><td className="px-3.5">합계</td><td className="num">{total.customers}</td><td className="num">100%</td><td className="num">{total.trips}</td><td className="num">{total.people}</td><td className="num">{krw(total.sale)}</td><td className="num">{total.customers ? krw(total.sale / total.customers) : "-"}</td><td className="num">{total.repeat}명</td></tr></tfoot>}
      </table>
    </div>
  );
}
function CustomerTable({ list }: { list: CustomerStat[] }) {
  return (
    <div className="max-h-[60vh] overflow-auto">
      <table className="admin-table min-w-[900px]">
        <thead className="sticky top-0 z-10"><tr><th>고객</th><th>연락처</th><th className="num">여행</th><th className="num">취소</th><th className="num">인원</th><th className="num">판매금액</th><th>처음 · 최근 출발</th><th>최근 상품</th><th>다녀온 지역</th></tr></thead>
        <tbody>
          {list.slice(0, 300).map((c) => (
            <tr key={c.key}>
              <td className="whitespace-nowrap font-bold text-[var(--admin-text-strong)]">{c.customerId ? <Link href={`/mng/cms/customers/${encodeURIComponent(c.customerId)}`} className="hover:text-[var(--admin-primary)]">{c.name}</Link> : c.name}{c.upcoming > 0 && <span className="admin-chip admin-chip--success ml-1.5">출발 예정</span>}{!c.customerId && <span className="admin-chip admin-chip--gray ml-1.5" title="고객 목록에 없는 예약자">미등록</span>}</td>
              <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{c.phone || "-"}</td>
              <td className="num font-bold">{c.trips}</td><td className="num">{c.cancels || "-"}</td><td className="num">{c.people}</td><td className="num">{krw(c.sale)}</td>
              <td className="whitespace-nowrap text-xs tabular-nums">{c.firstDepart ? <>{c.firstDepart.slice(2)}{c.lastDepart !== c.firstDepart && <span className="block text-[var(--admin-text-muted)]">{c.lastDepart.slice(2)}</span>}</> : "-"}</td>
              <td className="max-w-64 truncate" title={c.lastProduct}>{c.lastProduct || "-"}</td>
              <td className="text-xs text-[var(--admin-text-muted)]">{c.regions.join(" · ") || "-"}</td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={9} className="py-8 text-center text-[var(--admin-text-muted)]">해당하는 고객이 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** 고객관리 › 고객 분석: 여행 횟수·지역 상품·연령대별 고객과 여행 기록 */
export default async function CustomerAnalysisPage({ searchParams }: PageProps<"/mng/customers/analysis">) {
  const sp = await searchParams;
  const tab = oneOf(sp.tab, ["count", "product", "age", "history"] as const, "count");
  const pick = str(sp.pick), q = str(sp.q).toLowerCase();
  const from = isDay(sp.from) ? sp.from : "", to = isDay(sp.to) ? sp.to : "";
  const today = todayKst();
  const [{ stats, customers }, pluuug] = await Promise.all([customerStats(today), pluuugState().catch(() => null)]);
  const active = stats.filter((c) => c.trips > 0);
  const total = agg("합계", active);
  const link = (k: string) => hrefOf("/mng/customers/analysis", { tab, pick: pick === k ? "" : k });

  const byCount = COUNT_BUCKETS.map((b) => agg(b, active.filter((c) => countBucket(c.trips) === b)));
  const byAge = AGE_BANDS.map((b) => agg(b, active.filter((c) => ageBand(c.age) === b)));
  const regions = [...new Set(active.flatMap((c) => c.history.filter((t) => t.status !== "cancelled").map((t) => t.region || "미지정")))].sort((a, b) => a.localeCompare(b, "ko"));
  const inRegion = (r: string) => active.map((c) => ({ c, h: c.history.filter((t) => t.status !== "cancelled" && (t.region || "미지정") === r) })).filter((x) => x.h.length);
  const byRegion: Agg[] = regions.map((r) => { const l = inRegion(r); return { key: r, customers: l.length, trips: l.reduce((a, x) => a + x.h.length, 0), people: l.reduce((a, x) => a + x.h.reduce((s, t) => s + t.people, 0), 0), sale: l.reduce((a, x) => a + x.h.reduce((s, t) => s + t.saleAmount, 0), 0), repeat: l.filter((x) => x.h.length >= 2).length }; }).sort((a, b) => b.sale - a.sale);
  const prodMap = new Map<string, { customers: Set<string>; trips: number; people: number; sale: number; region: string }>();
  for (const c of active) for (const t of c.history) { if (t.status === "cancelled") continue; const k = t.productName || "상품명 없음"; const g = prodMap.get(k) ?? { customers: new Set<string>(), trips: 0, people: 0, sale: 0, region: t.region }; g.customers.add(c.key); g.trips++; g.people += t.people; g.sale += t.saleAmount; prodMap.set(k, g); }
  const byProduct = [...prodMap.entries()].sort((a, b) => b[1].sale - a[1].sale).slice(0, 30);
  const picked = !pick ? [] : tab === "count" ? active.filter((c) => countBucket(c.trips) === pick) : tab === "age" ? active.filter((c) => ageBand(c.age) === pick) : tab === "product" ? inRegion(pick).map((x) => x.c) : [];
  const history = stats.flatMap((c) => c.history.map((t) => ({ t, c }))).filter(({ t, c }) => (!from && !to || inPeriod(t.departDate, { from: from || "0000-00-00", to: to || "9999-99-99" })) && (!q || [c.name, c.phone, t.productName, t.region, t.code].some((x) => x.toLowerCase().includes(q)))).sort((a, b) => (b.t.departDate || "").localeCompare(a.t.departDate || ""));
  const genders = ["M", "F", ""].map((g) => ({ label: GENDER_LABEL[g] ?? "미입력", n: active.filter((c) => (GENDER_LABEL[c.gender] ? c.gender : "") === g).length }));

  return (
    <>
      <PageHead
        crumb="고객"
        title="고객 분석"
        desc={<>예약과 정산을 고객별로 묶어 여행 횟수·지역·연령대별로 봅니다. 같은 고객은 연락처로 구분하고, 취소한 예약은 횟수와 금액에서 뺍니다. 연령대·성별은 <Link href="/mng/cms/customers" className="underline">고객 목록</Link>에 생년월일·성별을 적은 고객만 나뉩니다.</>}
        stats={[
          { label: "여행한 고객", value: `${total.customers}명` },
          { label: "재방문 고객(2회 이상)", value: `${total.repeat}명 · ${pct(total.repeat, total.customers)}` },
          { label: "여행 건수 · 인원", value: `${total.trips}건 · ${total.people}명` },
          { label: "판매금액", value: krw(total.sale) },
          { label: "고객 목록", value: `${customers.length}명` },
        ]}
        actions={<div className="flex flex-wrap justify-end gap-2">{TABS.map(([id, label, icon]) => <Link key={id} href={hrefOf("/mng/customers/analysis", { tab: id === "count" ? "" : id })} aria-current={id === tab ? "page" : undefined} className={`admin-btn admin-btn--xs ${id === tab ? "admin-btn--primary" : "admin-btn--light"}`}><i className={icon} /> {label}</Link>)}</div>}
      />
      {tab === "count" && pluuug && <PluuugImportPanel state={pluuug} />}
      {tab === "count" && <section className="admin-card"><div className="admin-card__head"><div><h2>여행 횟수별</h2><p className="admin-card__desc">횟수를 누르면 아래에 그 고객들이 나옵니다.</p></div><CustomerSyncButton /></div><div className="admin-card__body admin-card__body--flush"><AggTable first="여행 횟수" rows={byCount} total={total} hrefFor={link} current={pick} /></div></section>}
      {tab === "age" && (
        <section className="admin-card"><div className="admin-card__head"><div><h2>연령대별</h2><p className="admin-card__desc">성별: {genders.map((g) => `${g.label} ${g.n}명`).join(" · ")}</p></div></div><div className="admin-card__body admin-card__body--flush"><AggTable first="연령대" rows={byAge} total={total} hrefFor={link} current={pick} /></div></section>
      )}
      {tab === "product" && <>
        <section className="admin-card"><div className="admin-card__head"><div><h2>지역별</h2><p className="admin-card__desc">한 고객이 여러 지역을 다녀오면 지역마다 한 번씩 셉니다. 지역을 누르면 그 지역 고객이 나옵니다.</p></div></div><div className="admin-card__body admin-card__body--flush"><AggTable first="지역" rows={byRegion} total={total} hrefFor={link} current={pick} /></div></section>
        <section className="admin-card"><div className="admin-card__head"><div><h2>상품별</h2><p className="admin-card__desc">판매금액이 큰 순으로 30개</p></div></div>
          <div className="admin-card__body admin-card__body--flush overflow-auto"><table className="admin-table"><thead><tr><th>상품</th><th>지역</th><th className="num">고객 수</th><th className="num">예약 건수</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">1건 평균</th></tr></thead>
            <tbody>{byProduct.map(([k, g]) => <tr key={k}><td className="max-w-96 font-bold text-[var(--admin-text-strong)]">{k}</td><td>{g.region || "-"}</td><td className="num">{g.customers.size}</td><td className="num">{g.trips}</td><td className="num">{g.people}</td><td className="num">{krw(g.sale)}</td><td className="num">{krw(g.sale / g.trips)}</td></tr>)}
              {!byProduct.length && <tr><td colSpan={7} className="py-8 text-center text-[var(--admin-text-muted)]">아직 여행 기록이 없습니다.</td></tr>}</tbody></table></div>
        </section>
      </>}
      {tab !== "history" && pick && <section className="admin-card"><div className="admin-card__head"><div><h2>{pick} 고객 {picked.length}명</h2><p className="admin-card__desc">여행 횟수가 많은 순{picked.length > 300 ? " · 300명까지 표시" : ""}</p></div><Link href={hrefOf("/mng/customers/analysis", { tab })} className="btn-ghost"><i className="ri-close-line" /> 닫기</Link></div><div className="admin-card__body admin-card__body--flush"><CustomerTable list={picked} /></div></section>}
      {tab === "history" && (
        <section className="admin-card">
          <form className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3 text-sm">
            <input type="hidden" name="tab" value="history" />
            <input name="q" defaultValue={str(sp.q)} placeholder="고객 · 연락처 · 상품 · 지역" className="w-56" aria-label="검색" />
            <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">출발일 <input type="date" name="from" defaultValue={from} /> ~ <input type="date" name="to" defaultValue={to} /></label>
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            {(q || from || to) && <Link href="/mng/customers/analysis?tab=history" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
            <span className="ml-auto text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{history.length}</b>건</span>
          </form>
          <div className="max-h-[68vh] overflow-auto">
            <table className="admin-table min-w-[980px]">
              <thead className="sticky top-0 z-10"><tr><th>출발일</th><th>고객</th><th>연락처</th><th>상품</th><th>지역</th><th className="num">인원</th><th className="num">판매금액</th><th>상태</th><th>번호</th></tr></thead>
              <tbody>
                {history.slice(0, 500).map(({ t, c }) => (
                  <tr key={t.key}>
                    <td className="whitespace-nowrap tabular-nums">{t.departDate ? dayLabel(t.departDate) : "-"}</td>
                    <td className="whitespace-nowrap font-bold text-[var(--admin-text-strong)]">{c.name}{c.trips >= 2 && <span className="admin-chip ml-1.5">{c.trips}회</span>}</td>
                    <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{c.phone || "-"}</td>
                    <td className="max-w-80 truncate" title={t.productName}>{t.productName || "-"}</td>
                    <td>{t.region || "-"}</td><td className="num">{t.people}</td><td className="num">{krw(t.saleAmount)}</td>
                    <td><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span></td>
                    <td className="whitespace-nowrap"><Link href={t.href} className="text-[var(--admin-primary)] hover:underline">{t.code}</Link></td>
                  </tr>
                ))}
                {!history.length && <tr><td colSpan={9} className="py-10 text-center text-[var(--admin-text-muted)]">조건에 맞는 여행 기록이 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
          {history.length > 500 && <p className="border-t border-[var(--admin-border)] p-3 text-center text-xs text-[var(--admin-text-muted)]">최근 500건만 표시합니다. 검색이나 기간으로 좁혀 보세요.</p>}
        </section>
      )}
    </>
  );
}
