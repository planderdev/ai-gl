import Link from "next/link";
import PageHead from "@/components/PageHead";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements, syncPaidBookings } from "@/lib/settlements/service";
import { RECEIPT_METHOD_LABEL, STAGE_LABEL, stageOf } from "@/lib/settlements/calc";
import { inPeriod, monthStart, oneOf, periodOf, str } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const METHODS = ["bank", "card", "cash", "etc"] as const;
const methodLabel = (m?: string | null) => (m && m in RECEIPT_METHOD_LABEL ? RECEIPT_METHOD_LABEL[m as keyof typeof RECEIPT_METHOD_LABEL] : "미지정");

/** 정산관리 › 입금 현황: 모든 정산의 입금 내역을 입금일·출발일 기간으로 모아 본다 */
export default async function ReceiptsPage({ searchParams }: PageProps<"/mng/settlements/receipts">) {
  const sp = await searchParams;
  const today = todayKst();
  const basis = oneOf(sp.basis, ["paid", "depart"] as const, "paid");
  const p = periodOf(sp, { from: monthStart(today), to: today });
  const method = oneOf(sp.method, ["", ...METHODS, "none"] as const, "");
  const q = str(sp.q).toLowerCase();
  await syncPaidBookings().catch(() => null);
  const rows = (await listSettlements())
    .flatMap((s) => s.receipts.map((r) => ({ s, r })))
    .filter(({ s, r }) => inPeriod(basis === "paid" ? r.date : s.departDate, p))
    .filter(({ r }) => !method || (method === "none" ? !r.method : r.method === method))
    .filter(({ s, r }) => !q || [s.code, s.customerName, s.productName, s.manager ?? "", r.memo ?? ""].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => b.r.date.localeCompare(a.r.date) || a.s.code.localeCompare(b.s.code));
  const total = rows.reduce((a, x) => a + x.r.amount, 0);
  const by = (m: string) => rows.filter(({ r }) => (r.method ?? "none") === m).reduce((a, x) => a + x.r.amount, 0);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="입금 현황"
        desc="고객에게 받은 돈을 입금 한 건씩 모았습니다. 입금은 정산 상세의 ‘판매·입금’ 탭이나 은행 입금 화면의 ‘연결’에서 넣고, 고객 사이트 결제분은 자동으로 들어옵니다."
        stats={[
          { label: "입금", value: `${rows.length}건` },
          { label: "합계", value: krw(total) },
          { label: "계좌이체", value: krw(by("bank")) },
          { label: "카드", value: krw(by("card")) },
          { label: "현금·기타·미지정", value: krw(by("cash") + by("etc") + by("none")) },
        ]}
        actions={<SettlementTabs current="receipts" />}
      />
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <select name="basis" defaultValue={basis} aria-label="기준일"><option value="paid">입금일 기준</option><option value="depart">출발일 기준</option></select>
            <input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
            <select name="method" defaultValue={method} aria-label="입금 수단"><option value="">수단 전체</option>{METHODS.map((m) => <option key={m} value={m}>{RECEIPT_METHOD_LABEL[m]}</option>)}<option value="none">미지정</option></select>
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 정산번호 검색" className="w-52" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            <Link href="/mng/settlements/receipts" className="text-xs text-[var(--admin-text-muted)] underline">이번 달</Link>
          </form>
          <Link href="/mng/deposits" className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-bank-line" /> 은행 입금 연결</Link>
        </div>
        <div className="admin-card__body admin-card__body--flush max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[1100px]">
            <thead className="sticky top-0 z-10"><tr><th>입금일</th><th>수단</th><th className="num">입금액</th><th>메모</th><th>출발일</th><th>정산번호</th><th>상품 · 예약자</th><th className="num">판매금액</th><th className="num">남은 미수</th><th>단계</th></tr></thead>
            <tbody>
              {rows.map(({ s, r }) => { const left = s.saleAmount - s.paidAmount; return (
                <tr key={`${s.id}:${r.id}`}>
                  <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{r.date.slice(2)}</td>
                  <td className="whitespace-nowrap">{methodLabel(r.method)}</td>
                  <td className={`num font-semibold ${r.amount < 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}`}>{krw(r.amount)}</td>
                  <td className="max-w-56 text-xs text-[var(--admin-text-muted)]">{r.memo ?? ""}</td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{s.departDate.slice(2)}</td>
                  <td className="whitespace-nowrap"><Link href={`/mng/settlements/${s.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.code}</Link></td>
                  <td className="min-w-56 max-w-96"><span className="block truncate" title={s.productName}>{s.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{s.customerName}{s.manager ? ` · 담당 ${s.manager}` : ""}</span></td>
                  <td className="num">{krw(s.saleAmount)}</td>
                  <td className="num">{left > 0 ? <b className="text-[var(--admin-danger)]">{krw(left)}</b> : left < 0 ? <span className="text-[var(--admin-warning)]">초과 {krw(-left)}</span> : <span className="text-[var(--admin-success)]">완납</span>}</td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{STAGE_LABEL[stageOf(s)]}</td>
                </tr>
              ); })}
              {!rows.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">이 기간에 들어온 입금이 없습니다.</td></tr>}
            </tbody>
            {rows.length > 0 && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={2} className="px-3.5 py-3 text-sm">합계 {rows.length}건</td><td className="num px-3.5">{krw(total)}</td><td colSpan={7} /></tr></tfoot>}
          </table>
        </div>
      </section>
    </>
  );
}
