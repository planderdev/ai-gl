import Link from "next/link";
import PageHead from "@/components/PageHead";
import SettlementTabs from "@/components/SettlementTabs";
import { listTrips, type Trip } from "@/lib/trips/service";
import { oneOf, str } from "@/lib/period";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const STATES = [["", "전체"], ["todo", "환불할 것"], ["requested", "환불 요청"], ["done", "환불 완료"], ["none", "환불 없음"]] as const;
const LABEL: Record<Trip["refundStatus"], [string, string]> = { none: ["없음", "admin-chip admin-chip--gray"], requested: ["요청", "admin-chip admin-chip--warning"], done: ["완료", "admin-chip admin-chip--success"] };
/** 취소됐는데 받은 돈이 있고 환불 완료가 아닌 건 = 돌려줄 돈이 남았을 수 있는 건 */
const todo = (t: Trip) => t.refundStatus !== "done" && (t.refundStatus === "requested" || t.paidAmount > 0);

/** 정산관리 › 환불 현황: 취소된 예약과 환불 진행. 환불 내용은 예약 상세의 ‘취소 / 환불’에서 적는다 */
export default async function RefundsPage({ searchParams }: PageProps<"/settlements/refunds">) {
  const sp = await searchParams;
  const state = oneOf(sp.state, ["", "todo", "requested", "done", "none"] as const, "");
  const q = str(sp.q).toLowerCase();
  const pool = (await listTrips()).filter((t) => t.status === "cancelled" || t.refundStatus !== "none" || t.refundAmount > 0);
  const list = pool
    .filter((t) => !state || (state === "todo" ? todo(t) : t.refundStatus === state))
    .filter((t) => !q || [t.code, t.customerName, t.productName, t.cancelReason].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => (b.cancelDate || b.refundDate).localeCompare(a.cancelDate || a.refundDate));
  const done = pool.filter((t) => t.refundStatus === "done");
  const waiting = pool.filter(todo);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="환불 현황"
        desc="취소된 예약과 환불 진행 상황입니다. 환불 상태·금액·환불일은 예약번호를 눌러 예약 상세의 ‘취소 / 환불’ 칸에 적습니다. 정산이 붙은 예약은 환불한 만큼 정산의 ‘판매·입금’에 음수 입금을 넣어 입금액을 맞추세요."
        stats={[
          { label: "취소·환불 건", value: `${pool.length}건` },
          { label: "환불할 것", value: `${waiting.length}건 · 받은 돈 ${krw(waiting.reduce((a, t) => a + t.paidAmount, 0))}` },
          { label: "환불 완료", value: `${done.length}건 · ${krw(done.reduce((a, t) => a + t.refundAmount, 0))}` },
        ]}
        actions={<SettlementTabs current="refunds" />}
      />
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <select name="state" defaultValue={state} aria-label="환불 상태">{STATES.map(([k, l]) => <option key={k || "all"} value={k}>{l}</option>)}</select>
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 사유 검색" className="w-52" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
          </form>
          <span className="text-xs text-[var(--admin-text-muted)]">{list.length}건</span>
        </div>
        <div className="admin-card__body admin-card__body--flush max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[1180px]">
            <thead className="sticky top-0 z-10"><tr><th>취소일</th><th>환불</th><th>환불일</th><th className="num">환불액</th><th className="num">받은 돈</th><th className="num">판매금액</th><th>예약번호</th><th>상품 · 예약자</th><th>출발일</th><th>취소 사유</th><th>정산</th></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.key}>
                  <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{t.cancelDate ? t.cancelDate.slice(2) : "-"}</td>
                  <td className="whitespace-nowrap"><span className={LABEL[t.refundStatus][1]}>{LABEL[t.refundStatus][0]}</span>{todo(t) && t.refundStatus === "none" && <span className="ml-1 text-xs text-[var(--admin-danger)]">확인 필요</span>}</td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.refundDate ? t.refundDate.slice(2) : "-"}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{t.refundAmount ? krw(t.refundAmount) : "-"}</td>
                  <td className="num">{krw(t.paidAmount)}</td><td className="num text-[var(--admin-text-muted)]">{krw(t.saleAmount)}</td>
                  <td className="whitespace-nowrap"><Link href={t.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link></td>
                  <td className="min-w-56 max-w-96"><span className="block truncate" title={t.productName}>{t.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{t.customerName} · {t.people}명</span></td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.departDate ? t.departDate.slice(2) : "-"}</td>
                  <td className="max-w-64 text-xs text-[var(--admin-text-muted)]">{t.cancelReason.slice(0, 100) || "-"}</td>
                  <td className="whitespace-nowrap">{t.settlementId ? <Link href={`/settlements/${t.settlementId}`} className="text-[var(--admin-primary)] hover:underline">{t.settlementCode}</Link> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={11} className="py-10 text-center text-[var(--admin-text-muted)]">{pool.length ? "조건에 맞는 건이 없습니다." : "취소되거나 환불된 예약이 없습니다."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
