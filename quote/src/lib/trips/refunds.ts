import { getSiteSettings, updateItem } from "@/lib/cms/service";
import { toConfig } from "@/lib/sgl/catalog";
import { estimateRefund, parseCancelTable, type CancelRule, type RefundEstimate } from "@/lib/sgl/cancel";
import { listTrips, type Trip } from "./service";

/**
 * 환불 현황: 취소된 예약의 취소 수수료 · 환불 예정액 계산과 ‘이 금액으로 확정’.
 * - 계산은 `sgl/cancel.ts` 의 `estimateRefund` 한 곳에서 한다. 입력은 행사(Trip)의 판매금액 · 받은 돈 · 출발일 · 취소일.
 * - 취소일은 예약의 ‘취소일’ 칸이나 상태 변경 이력의 취소 기록일 때만 쓴다. 수정일로 짐작한 날(`cancelDateFrom: "updated"`)로는 계산하지 않는다.
 * - 환불 완료된 건은 다시 계산하지 않는다(환불한 만큼 정산의 입금액을 줄였으면 ‘받은 돈’이 달라져 계산이 어긋난다).
 * - 확정은 예약의 환불 금액 칸만 적는다. 환불 상태(요청 · 완료)와 환불일은 담당자가 예약 상세에서 바꾼다.
 */
export class RefundError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

const NO_RULE: CancelRule = { freeDays: 0, feePercent: 0, tiers: [] };

/** 환불 계산에 쓸 취소일(믿을 수 있는 출처일 때만) */
export const trustedCancelDate = (t: Pick<Trip, "cancelDate" | "cancelDateFrom">) => (t.cancelDateFrom === "field" || t.cancelDateFrom === "log" ? t.cancelDate : "");

/** 취소 예약 한 건의 계산. 취소되지 않았거나 환불 완료된 건은 null(계산하지 않는다) */
export function refundEstimateOf(t: Trip, rule: CancelRule): RefundEstimate | null {
  if (t.status !== "cancelled" || t.refundStatus === "done") return null;
  return estimateRefund({ saleAmount: t.saleAmount, paidAmount: t.paidAmount, departDate: t.departDate, cancelDate: trustedCancelDate(t) }, rule);
}

export interface RefundRow {
  trip: Trip;
  estimate: RefundEstimate | null;
  /** 기록한 환불액 − 계산한 환불 예정액. 계산하지 못했으면 null, 같으면 0 */
  diff: number | null;
}
const rowOf = (t: Trip, rule: CancelRule): RefundRow => { const estimate = refundEstimateOf(t, rule); return { trip: t, estimate, diff: estimate?.ok ? t.refundAmount - estimate.refund : null }; };
export interface RefundBoard {
  /** 지금 계산에 쓰는 수수료 규칙 */
  rule: CancelRule;
  /** 설정에 적힌 표를 읽지 못했을 때의 안내. 이때는 계산하지 않는다(의도하지 않은 수수료율로 금액을 내지 않는다) */
  tableProblem: string;
  /** 취소된 예약 전체 */
  rows: RefundRow[];
  /** 취소되지 않았는데 환불 값이 적힌 예약 — 이 화면에서 다루지 않으므로 어디 있는지만 알려 준다 */
  others: Trip[];
}
export async function refundBoard(): Promise<RefundBoard> {
  const [trips, settings] = await Promise.all([listTrips(), getSiteSettings()]);
  const bad = parseCancelTable(settings.cancel_fee_table).errors;
  const rule = bad.length ? NO_RULE : toConfig(settings).cancel;
  return {
    rule,
    tableProblem: bad.length ? `설정에 적힌 취소 수수료 표를 읽지 못해 환불 예정액을 계산하지 않았습니다(${bad[0]}).` : "",
    rows: trips.filter((t) => t.status === "cancelled").map((t) => rowOf(t, rule)),
    others: trips.filter((t) => t.status !== "cancelled" && (t.refundStatus !== "none" || t.refundAmount > 0)),
  };
}

export interface RefundConfirmed { bookingId: string; refundAmount: number; fee: number; percent: number; basis: string }
/**
 * 계산한 환불 예정액을 그 예약의 환불 금액 칸에 적는다. 금액은 여기서 다시 계산하고 요청 값에서 받지 않는다.
 * expect(화면에서 본 금액)와 다르면 409 — 그사이 입금 · 취소일 · 수수료 표가 바뀐 것이므로 화면을 새로 읽게 한다.
 */
export async function confirmRefund(bookingId: string, expect: number): Promise<RefundConfirmed> {
  const { rows, tableProblem } = await refundBoard();
  const row = rows.find((r) => r.trip.bookingId === bookingId);
  if (!row) throw new RefundError("취소된 예약을 찾지 못했습니다. 화면을 새로 고쳐 확인하세요.", 404);
  if (row.trip.refundStatus === "done") throw new RefundError("환불 완료된 예약은 금액을 다시 계산하지 않습니다. 고치려면 예약 상세의 ‘취소 / 환불’에서 직접 고치세요.");
  if (tableProblem) throw new RefundError(tableProblem);
  const est = row.estimate;
  if (!est) throw new RefundError("환불 예정액을 계산할 수 없는 예약입니다.");
  if (!est.ok) throw new RefundError(`환불 예정액을 계산할 수 없습니다(${est.reason}). 예약 상세에서 값을 채운 뒤 다시 확인하세요.`);
  const won = (v: number) => `${v.toLocaleString("ko-KR")}원`;
  if (est.refund !== expect) throw new RefundError(`화면에서 본 금액(${won(expect)})과 지금 계산한 금액(${won(est.refund)})이 다릅니다. 그사이 입금 · 취소일 · 수수료 표가 바뀌었습니다. 화면을 새로 고친 뒤 다시 확인하세요.`);
  const saved = await updateItem("bookings", bookingId, { refund_amount: est.refund });
  if (!saved) throw new RefundError("예약을 찾지 못했습니다.", 404);
  return { bookingId, refundAmount: est.refund, fee: est.fee, percent: est.percent, basis: est.basis };
}
