import Link from "next/link";
import PageHead from "@/components/PageHead";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements } from "@/lib/settlements/service";
import { CATEGORY_LABEL, COST_CATEGORIES, sumOf, summarize, type GroupSummary } from "@/lib/settlements/calc";
import { krw } from "@/lib/format";
import { requirePage } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

const SCOPES = [["all", "전체"], ["confirmed", "확정 이상"], ["closed", "마감만"]] as const;
const rate = (g: GroupSummary) => (g.profitRate == null ? "-" : `${(g.profitRate * 100).toFixed(1)}%`);

function SummaryTable({ title, hint, first, rows, total, label }: { title: string; hint: string; first: string; rows: GroupSummary[]; total: GroupSummary; label?: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((g) => Math.abs(g.profit)));
  const line = (g: GroupSummary, name: string, bold = false) => (
    <tr key={name} className={bold ? "bg-[var(--admin-surface-muted)] font-bold" : ""}>
      <td className="whitespace-nowrap font-bold text-[var(--admin-text-strong)]">{name}</td>
      <td className="num">{g.count}</td><td className="num">{g.people}</td><td className="num font-semibold">{krw(g.sale)}</td>
      {COST_CATEGORIES.map((c) => <td key={c} className="num">{krw(g.byCategory[c])}</td>)}
      <td className="num font-semibold">{krw(g.cost)}</td><td className="num">{krw(g.income)}</td>
      <td className="num whitespace-nowrap"><b className={g.profit < 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}>{krw(g.profit)}</b>{!bold && <span className="mt-1 block h-1 rounded bg-[var(--admin-surface-muted)]"><span className={`block h-1 rounded ${g.profit < 0 ? "bg-[var(--admin-danger)]" : "bg-[var(--admin-primary)]"}`} style={{ width: `${Math.max(2, (Math.abs(g.profit) / max) * 100)}%` }} /></span>}</td>
      <td className="num">{rate(g)}</td><td className="num">{g.perPerson == null ? "-" : krw(g.perPerson)}</td>
      <td className={`num ${g.receivable > 0 ? "text-[var(--admin-danger)]" : ""}`}>{krw(g.receivable)}</td><td className="num">{krw(g.unpaid)}</td>
    </tr>
  );
  return (
    <section className="admin-card">
      <div className="admin-card__head"><h2>{title}</h2><span className="admin-card__desc">{hint}</span></div>
      <div className="admin-card__body admin-card__body--flush overflow-x-auto">
        <table className="admin-table min-w-[1400px]">
          <thead><tr><th>{first}</th><th className="num">건수</th><th className="num">인원</th><th className="num">판매금액</th>{COST_CATEGORIES.map((c) => <th key={c} className="num">{CATEGORY_LABEL[c]}</th>)}<th className="num">총경비</th><th className="num">기타수익</th><th className="num">수익</th><th className="num">수익률</th><th className="num">1인당 수익</th><th className="num">미수금</th><th className="num">미지급</th></tr></thead>
          <tbody>
            {rows.map((g) => line(g, label ? label(g.key) : g.key))}
            {rows.length > 1 && line(total, "합계", true)}
            {!rows.length && <tr><td colSpan={COST_CATEGORIES.length + 11} className="py-8 text-center text-[var(--admin-text-muted)]">해당하는 정산이 없습니다.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 정산관리 › 수익 현황: 출발 월·지역·상품별 수지 */
export default async function SettlementReportPage({ searchParams }: PageProps<"/mng/settlements/report">) {
  await requirePage("profit.view"); // 관리자만
  const q = await searchParams;
  const scope = SCOPES.some(([k]) => k === q.scope) ? (q.scope as (typeof SCOPES)[number][0]) : "all";
  const year = typeof q.year === "string" && /^\d{4}$/.test(q.year) ? q.year : "";
  const all = await listSettlements();
  const years = [...new Set(all.map((s) => s.departDate.slice(0, 4)))].sort().reverse();
  const list = all.filter((s) => (scope === "all" || (scope === "confirmed" ? s.confirmed || s.closed : s.closed)) && (!year || s.departDate.startsWith(year)));
  const total = sumOf("합계", list);
  const href = (p: { scope?: string; year?: string }) => { const u = new URLSearchParams(); const sc = p.scope ?? scope, y = p.year ?? year; if (sc !== "all") u.set("scope", sc); if (y) u.set("year", y); const s = u.toString(); return `/mng/settlements/report${s ? `?${s}` : ""}`; };
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="수익 현황"
        desc="정산을 출발 월·지역·담당자·상품으로 묶은 수지입니다. 수익 = 판매금액 + 기타수익 − 총경비. 정산중인 건은 금액이 바뀔 수 있으니, 확정된 숫자만 보려면 ‘확정 이상’이나 ‘마감만’을 고르세요."
        stats={[
          { label: "정산", value: `${total.count}건 · ${total.people}명` },
          { label: "판매금액", value: krw(total.sale) },
          { label: "총경비", value: krw(total.cost) },
          { label: "수익", value: krw(total.profit) },
          { label: "수익률", value: rate(total) },
          { label: "1인당 수익", value: total.perPerson == null ? "-" : krw(total.perPerson) },
        ]}
        actions={<SettlementTabs current="report" />}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-[var(--admin-text-muted)]">범위</span>
        {SCOPES.map(([k, label]) => <Link key={k} href={href({ scope: k })} aria-current={scope === k ? "true" : undefined} className={`admin-chip ${scope === k ? "" : "admin-chip--gray"}`}>{label}</Link>)}
        <span className="ml-3 text-sm text-[var(--admin-text-muted)]">출발 연도</span>
        <Link href={href({ year: "" })} className={`admin-chip ${!year ? "" : "admin-chip--gray"}`}>전체</Link>
        {years.map((y) => <Link key={y} href={href({ year: y })} className={`admin-chip ${year === y ? "" : "admin-chip--gray"}`}>{y}년</Link>)}
        <a href="/api/settlements/export" download className="admin-btn admin-btn--light ml-auto"><i className="ri-file-excel-2-line" /> 엑셀 내려받기</a>
      </div>
      <SummaryTable title="출발 월별" hint="출발일이 속한 달 기준" first="출발 월" rows={summarize(list, (s) => s.departDate.slice(0, 7))} total={total} label={(k) => `${k.slice(2, 4)}년 ${Number(k.slice(5, 7))}월`} />
      <SummaryTable title="지역별" hint="여행상품의 지역" first="지역" rows={summarize(list, (s) => s.region || "미지정")} total={total} />
      <SummaryTable title="담당자별" hint="정산에 적은 담당자" first="담당자" rows={summarize(list, (s) => s.manager || "미지정")} total={total} />
      <SummaryTable title="상품별" hint="여행상품(상품) 기준" first="상품" rows={summarize(list, (s) => s.productName || "상품명 없음").sort((a, b) => b.profit - a.profit)} total={total} />
    </>
  );
}
