import Link from "next/link";
import PageHead from "@/components/PageHead";
import RefundConfirmButton from "@/components/RefundConfirmButton";
import SettlementTabs from "@/components/SettlementTabs";
import { cancelRuleSummary, REFUND_SKIP_LABEL } from "@/lib/sgl/cancel";
import { needsRefund } from "@/lib/trips/labels";
import { refundBoard, type RefundRow } from "@/lib/trips/refunds";
import type { Trip } from "@/lib/trips/service";
import { oneOf, str } from "@/lib/period";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const STATES = [["", "전체"], ["todo", "환불할 것"], ["requested", "환불 요청"], ["done", "환불 완료"], ["none", "환불 없음"]] as const;
const LABEL: Record<Trip["refundStatus"], [string, string]> = { none: ["없음", "admin-chip admin-chip--gray"], requested: ["요청", "admin-chip admin-chip--warning"], done: ["완료", "admin-chip admin-chip--success"] };
/** 취소일을 어디서 알았는지(취소일 칸이면 따로 적지 않는다) */
const CANCEL_FROM: Record<Trip["cancelDateFrom"], string> = { "": "", field: "", log: "상태 변경 기록", updated: "수정일 · 추정" };
const SETTINGS_HREF = "/mng/cms/settings/cancellation";

/** 계산 칸 두 개(취소 수수료 · 환불 예정액). 금액은 서버(`refundBoard`)가 계산한 값을 그대로 보여 준다 */
function CalcCells({ row }: { row: RefundRow }) {
  const { trip: t, estimate: e, diff } = row;
  if (!e) return <td colSpan={2} className="text-xs text-[var(--admin-text-soft)]">환불 완료 — 다시 계산하지 않습니다</td>;
  if (!e.ok) return (
    <td colSpan={2} className="text-xs">
      <span className="admin-chip admin-chip--gray" title={e.reason}>{REFUND_SKIP_LABEL[e.skip]}</span>
      <span className="mt-0.5 block text-[var(--admin-text-soft)]">{e.skip === "no_cancel_date" ? "예약 상세에 취소일을 적으면 계산합니다." : e.skip === "no_rule" || e.skip === "not_covered" ? "설정의 취소 수수료 표에 없는 경우입니다." : "값을 채우면 계산합니다."}</span>
    </td>
  );
  const same = diff === 0;
  return (
    <>
      <td className="num">
        <span className="block font-semibold text-[var(--admin-text-strong)]">{krw(e.fee)}</span>
        <span className="block whitespace-nowrap text-xs text-[var(--admin-text-soft)]">{e.basis}</span>
      </td>
      <td className="num">
        <span className="block font-bold text-[var(--admin-text-strong)]">{krw(e.refund)}</span>
        {e.short > 0 && <span className="block whitespace-nowrap text-xs text-[var(--admin-warning)]">수수료가 받은 돈보다 {krw(e.short)} 많습니다</span>}
        {same
          ? <span className="block whitespace-nowrap text-xs text-[var(--admin-text-soft)]">{t.refundAmount ? "기록한 환불액과 같습니다" : "돌려줄 금액이 없습니다"}</span>
          : <span className="mt-0.5 flex flex-col items-end gap-1">
              <span className={`admin-chip ${t.refundAmount ? "admin-chip--danger" : "admin-chip--warning"} !min-h-5 !px-1.5 !text-[11px]`}>{t.refundAmount ? `기록한 환불액이 ${krw(Math.abs(diff ?? 0))} ${(diff ?? 0) > 0 ? "많습니다" : "적습니다"}` : "환불액을 아직 적지 않았습니다"}</span>
              {t.bookingId && <RefundConfirmButton bookingId={t.bookingId} expect={e.refund} current={t.refundAmount} basis={`${e.basis} · 취소 수수료 ${krw(e.fee)}원`} />}
            </span>}
      </td>
    </>
  );
}

/** 정산관리 › 환불 현황: 취소된 예약과 환불 진행. 취소 수수료 표로 환불 예정액을 계산해 보여 주고, 담당자가 확인해 확정한다 */
export default async function RefundsPage({ searchParams }: PageProps<"/mng/settlements/refunds">) {
  const sp = await searchParams;
  const state = oneOf(sp.state, ["", "todo", "requested", "done", "none"] as const, "");
  const q = str(sp.q).toLowerCase();
  const { rule, tableProblem, rows, others } = await refundBoard();
  const list = rows
    .filter(({ trip: t }) => !state || (state === "todo" ? needsRefund(t) : t.refundStatus === state))
    .filter(({ trip: t }) => !q || [t.code, t.customerName, t.productName, t.cancelReason].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => (b.trip.cancelDate || b.trip.refundDate).localeCompare(a.trip.cancelDate || a.trip.refundDate));
  const done = rows.filter((r) => r.trip.refundStatus === "done");
  const waiting = rows.filter((r) => needsRefund(r.trip));
  const planned = waiting.flatMap((r) => (r.estimate?.ok ? [r.estimate.refund] : []));
  const summary = cancelRuleSummary(rule);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="환불 현황"
        desc="취소된 예약과 환불 진행 상황입니다. 취소 수수료와 환불 예정액은 설정의 취소 수수료 표로 계산한 값이고, ‘이 금액으로 확정’을 누르면 그 금액이 예약의 환불 금액 칸에 적힙니다. 환불 상태·환불일은 예약번호를 눌러 예약 상세의 ‘취소 / 환불’ 칸에 적고, 금액도 거기서 직접 고칠 수 있습니다. 정산이 붙은 예약은 환불한 만큼 정산의 ‘판매·입금’에 음수 입금을 넣어 입금액을 맞추세요."
        stats={[
          { label: "취소 예약", value: `${rows.length}건` },
          { label: "환불할 것", value: `${waiting.length}건 · 받은 돈 ${krw(waiting.reduce((a, r) => a + r.trip.paidAmount, 0))}` },
          { label: "환불 예정액(계산)", value: planned.length ? `${planned.length}건 · ${krw(planned.reduce((a, v) => a + v, 0))}` : "-" },
          { label: "환불 완료", value: `${done.length}건 · ${krw(done.reduce((a, r) => a + r.trip.refundAmount, 0))}` },
        ]}
        actions={<SettlementTabs current="refunds" />}
      />
      <section className="admin-card">
        <div className="admin-card__body flex flex-wrap items-center gap-x-3 gap-y-1.5 !py-3 text-sm">
          <b className="text-[var(--admin-text-strong)]">취소 수수료 기준</b>
          {tableProblem
            ? <span className="text-[var(--admin-danger)]">{tableProblem} 표를 다시 저장하면 계산합니다.</span>
            : summary
              ? <span>{summary}{!rule.tiers.length && <span className="text-[var(--admin-text-soft)]"> (표를 넣지 않아 ‘무료 취소 가능 일수’와 ‘기본 취소 수수료율’로 계산합니다)</span>}</span>
              : <span className="text-[var(--admin-text-muted)]">취소 수수료 표와 기본 수수료율이 모두 비어 있어 계산하지 않습니다.</span>}
          <span className="text-xs text-[var(--admin-text-soft)]">취소 수수료 = 판매금액 × 수수료율 · 환불 예정액 = 받은 돈 − 취소 수수료(0원 아래로는 내려가지 않습니다)</span>
          <Link href={SETTINGS_HREF} className="admin-btn admin-btn--light admin-btn--xs ml-auto"><i className="ri-settings-3-line" /> 취소 수수료 표 고치기</Link>
        </div>
      </section>
      {others.length > 0 && (
        <p className="text-sm text-[var(--admin-text-muted)]">
          취소되지 않았는데 환불 내용이 적힌 예약 {others.length}건은 이 표에 넣지 않습니다:{" "}
          {others.slice(0, 10).map((t, i) => <span key={t.key}>{i > 0 && ", "}<Link href={t.href} className="text-[var(--admin-primary)] hover:underline">{t.code}</Link></span>)}
          {others.length > 10 && ` 외 ${others.length - 10}건`}. 예약 상태를 ‘취소’로 바꾸거나 환불 칸을 비우세요.
        </p>
      )}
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
          <table className="admin-table min-w-[1480px]">
            <thead className="sticky top-0 z-10"><tr><th>취소일</th><th>환불</th><th>환불일</th><th className="num">환불액(기록)</th><th className="num">취소 수수료(계산)</th><th className="num">환불 예정액(계산)</th><th className="num">받은 돈</th><th className="num">판매금액</th><th>예약번호</th><th>상품 · 예약자</th><th>출발일</th><th>취소 사유</th><th>정산</th></tr></thead>
            <tbody>
              {list.map((row) => { const t = row.trip; return (
                <tr key={t.key}>
                  <td className="whitespace-nowrap tabular-nums"><span className={`block font-bold ${t.cancelDateFrom === "updated" ? "text-[var(--admin-text-muted)]" : "text-[var(--admin-text-strong)]"}`}>{t.cancelDate ? t.cancelDate.slice(2) : "-"}</span>{CANCEL_FROM[t.cancelDateFrom] && <span className="block text-[11px] text-[var(--admin-text-soft)]">{CANCEL_FROM[t.cancelDateFrom]}</span>}</td>
                  <td className="whitespace-nowrap"><span className={LABEL[t.refundStatus][1]}>{LABEL[t.refundStatus][0]}</span>{needsRefund(t) && t.refundStatus === "none" && <span className="ml-1 text-xs text-[var(--admin-danger)]">확인 필요</span>}</td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.refundDate ? t.refundDate.slice(2) : "-"}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{t.refundAmount ? krw(t.refundAmount) : "-"}</td>
                  <CalcCells row={row} />
                  <td className="num">{krw(t.paidAmount)}</td><td className="num text-[var(--admin-text-muted)]">{krw(t.saleAmount)}</td>
                  <td className="whitespace-nowrap"><Link href={t.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link></td>
                  <td className="min-w-56 max-w-96"><span className="block truncate" title={t.productName}>{t.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{t.customerName} · {t.people}명</span></td>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{t.departDate ? t.departDate.slice(2) : "-"}</td>
                  <td className="max-w-64 text-xs text-[var(--admin-text-muted)]">{t.cancelReason.slice(0, 100) || "-"}</td>
                  <td className="whitespace-nowrap">{t.settlementId ? <Link href={`/mng/settlements/${t.settlementId}`} className="text-[var(--admin-primary)] hover:underline">{t.settlementCode}</Link> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                </tr>
              ); })}
              {!list.length && <tr><td colSpan={13} className="py-10 text-center text-[var(--admin-text-muted)]">{rows.length ? "조건에 맞는 건이 없습니다." : "취소된 예약이 없습니다."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
