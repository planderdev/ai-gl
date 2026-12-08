import Link from "next/link";
import PageHead from "@/components/PageHead";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements } from "@/lib/settlements/service";
import { CATEGORY_LABEL, COST_CATEGORIES, STAGE_LABEL, stageOf, sumOf, totalsOf } from "@/lib/settlements/calc";
import { inPeriod, md, oneOf, periodOf, str } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { requirePage } from "@/lib/auth/access";

export const dynamic = "force-dynamic";
const SCOPES = [["all", "전체"], ["confirmed", "확정 이상"], ["closed", "마감만"]] as const;
const rate = (v: number | null) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);

/** 정산관리 › 수지계산서: 출발일 기간의 정산을 한 줄씩, 항목별 경비와 수익까지 펼쳐 본다 */
export default async function StatementPage({ searchParams }: PageProps<"/mng/settlements/statement">) {
  await requirePage("profit.view"); // 관리자만
  const sp = await searchParams;
  const today = todayKst();
  const p = periodOf(sp, { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` });
  const scope = oneOf(sp.scope, ["all", "confirmed", "closed"] as const, "all");
  const region = str(sp.region), manager = str(sp.manager), q = str(sp.q).toLowerCase();
  const inRange = (await listSettlements()).filter((s) => inPeriod(s.departDate, p));
  const regions = [...new Set(inRange.map((s) => s.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  const managers = [...new Set(inRange.map((s) => s.manager ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  const list = inRange
    .filter((s) => scope === "all" || (scope === "confirmed" ? s.confirmed || s.closed : s.closed))
    .filter((s) => (!region || s.region === region) && (!manager || (s.manager ?? "") === manager))
    .filter((s) => !q || [s.code, s.customerName, s.productName].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => a.departDate.localeCompare(b.departDate) || a.code.localeCompare(b.code));
  const g = sumOf("합계", list);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="수지계산서"
        desc="출발일이 이 기간에 드는 정산을 한 줄씩 펼쳤습니다. 수익 = 판매금액 + 기타수익 − 총경비. 정산중인 건은 금액이 바뀔 수 있으니 확정된 숫자만 보려면 범위를 ‘확정 이상’이나 ‘마감만’으로 바꾸세요."
        stats={[
          { label: "정산", value: `${g.count}건 · ${g.people}명` },
          { label: "판매금액", value: krw(g.sale) },
          { label: "총경비", value: krw(g.cost) },
          { label: "수익", value: krw(g.profit) },
          { label: "수익률", value: rate(g.profitRate) },
          { label: "1인당 수익", value: g.perPerson == null ? "-" : krw(g.perPerson) },
        ]}
        actions={<SettlementTabs current="statement" />}
      />
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[var(--admin-text-muted)]">출발일</span><input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
            <select name="scope" defaultValue={scope} aria-label="범위">{SCOPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select name="region" defaultValue={region} aria-label="지역"><option value="">지역 전체</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>
            <select name="manager" defaultValue={manager} aria-label="담당자"><option value="">담당자 전체</option>{managers.map((m) => <option key={m} value={m}>{m}</option>)}</select>
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 검색" className="w-44" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            <Link href="/mng/settlements/statement" className="text-xs text-[var(--admin-text-muted)] underline">올해</Link>
          </form>
          <a href="/api/settlements/export" download className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-file-excel-2-line" /> 엑셀</a>
        </div>
        <div className="admin-card__body admin-card__body--flush max-h-[72vh] overflow-auto">
          <table className="admin-table min-w-[1760px]">
            <thead className="sticky top-0 z-10"><tr><th>출발 ~ 도착</th><th>정산번호</th><th>상품 · 예약자</th><th className="num">인원</th><th className="num">판매금액</th>{COST_CATEGORIES.map((c) => <th key={c} className="num">{CATEGORY_LABEL[c]}</th>)}<th className="num">총경비</th><th className="num">기타수익</th><th className="num">수익</th><th className="num">수익률</th><th className="num">1인당</th><th>단계</th><th>담당자</th></tr></thead>
            <tbody>
              {list.map((s) => { const t = totalsOf(s); return (
                <tr key={s.id}>
                  <td className="whitespace-nowrap tabular-nums"><span className="text-[var(--admin-text-strong)]">{s.departDate.slice(2)}</span><span className="text-[var(--admin-text-soft)]"> ~ {md(s.returnDate)}</span></td>
                  <td className="whitespace-nowrap"><Link href={`/mng/settlements/${s.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.code}</Link></td>
                  <td className="min-w-56 max-w-80"><span className="block truncate" title={s.productName}>{s.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{s.customerName}{s.region ? ` · ${s.region}` : ""}</span></td>
                  <td className="num">{s.people}</td><td className="num font-semibold text-[var(--admin-text-strong)]">{krw(s.saleAmount)}</td>
                  {COST_CATEGORIES.map((c) => <td key={c} className="num">{t.byCategory[c] ? krw(t.byCategory[c]) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>)}
                  <td className="num font-semibold">{krw(t.cost)}</td><td className="num">{t.income ? krw(t.income) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className={`num font-bold ${t.profit < 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}`}>{krw(t.profit)}</td>
                  <td className="num">{rate(t.profitRate)}</td><td className="num">{t.perPerson == null ? "-" : krw(t.perPerson)}</td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{STAGE_LABEL[stageOf(s)]}</td><td className="whitespace-nowrap text-[var(--admin-text-muted)]">{s.manager || "-"}</td>
                </tr>
              ); })}
              {!list.length && <tr><td colSpan={COST_CATEGORIES.length + 12} className="py-10 text-center text-[var(--admin-text-muted)]">이 기간에 해당하는 정산이 없습니다.</td></tr>}
            </tbody>
            {list.length > 0 && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={3} className="px-3.5 py-3 text-sm">합계 {g.count}건</td><td className="num px-3.5">{g.people}</td><td className="num px-3.5">{krw(g.sale)}</td>{COST_CATEGORIES.map((c) => <td key={c} className="num px-3.5">{krw(g.byCategory[c])}</td>)}<td className="num px-3.5">{krw(g.cost)}</td><td className="num px-3.5">{krw(g.income)}</td><td className="num px-3.5">{krw(g.profit)}</td><td className="num px-3.5">{rate(g.profitRate)}</td><td className="num px-3.5">{g.perPerson == null ? "-" : krw(g.perPerson)}</td><td colSpan={2} /></tr></tfoot>}
          </table>
        </div>
      </section>
    </>
  );
}
