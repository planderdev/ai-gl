import type { ArrangeStatus, Settlement } from "@/types";
import { collectionById, optionLabel } from "@/lib/cms/schema";
import { getItem } from "@/lib/cms/service";
import { getSettlement } from "@/lib/settlements/service";
import { totalsOf, type SettlementTotals } from "@/lib/settlements/calc";
import { arrangeOf } from "./labels";
import { arrangementsOf, listRoundNotes, listStayNotes, type RoundRow, type StayRow } from "./rounds";
import type { Trip } from "./service";

/**
 * 예약 현황 › 하단 상세: 고른 예약(행사) 한 건의 예약 기록 · 정산 · 수배를 모아 읽는다(읽기만, 저장하지 않는다).
 * 금액은 예약 기록과 정산에 저장된 값을 그대로 쓰고, 정산 합계는 `calc.ts` 의 `totalsOf` 로만 낸다.
 * 예약 기록에서는 화면에 쓰는 칸만 꺼낸다(PG 주문번호·결제키·동의 기록은 넘기지 않는다).
 */
export interface BookingView {
  unitPrice: number; totalPrice: number; deposit: number; balance: number;
  payMethod: string; payPlan: string; payStatus: string; // 라벨(무통장입금 · 예약금 · 결제대기 …)
  payDue: number; payAmount: number; payDate: string; depositor: string; bankDeadline: string;
  email: string; companions: string; adminMemo: string; refundMemo: string;
  logs: { label: string; at: string }[]; // 상태 변경 이력(오래된 것부터)
}
export interface TripArrange {
  /** 일정을 못 뽑은 이유: 취소 · 출발일 없음 · 여행상품과 이어지지 않음 */
  reason: "" | "cancelled" | "nodate" | "unlinked";
  /** arrange · arrangeDate: 라운딩·숙박 현황에서 적은 수배 상태와 바꾼 날(여기서는 보기만 한다) */
  rounds: (RoundRow & { teeOff: string; memo: string; arrange: ArrangeStatus; arrangeDate: string })[];
  stays: (StayRow & { memo: string; arrange: ArrangeStatus; arrangeDate: string })[];
}
export interface TripDetail { trip: Trip; booking: BookingView | null; settlement: Settlement | null; totals: SettlementTotals | null; arrange: TripArrange | null }

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const n = (v: unknown) => Number(v) || 0;

/** arrange: 라운딩·숙박 탭을 열 때만 여행상품에 출발일을 대입한다 */
export async function tripDetail(trip: Trip, opts: { arrange?: boolean } = {}): Promise<TripDetail> {
  const c = collectionById("bookings")!;
  const [raw, settlement, arr] = await Promise.all([
    trip.bookingId ? getItem(c, trip.bookingId).catch(() => null) : null,
    trip.settlementId ? getSettlement(trip.settlementId).catch(() => null) : null,
    opts.arrange ? Promise.all([arrangementsOf([trip]), listRoundNotes().catch(() => []), listStayNotes().catch(() => [])]) : null,
  ]);
  const label = (key: string) => (raw && s(raw[key]) ? optionLabel(c, key, raw[key]) : "");
  const booking: BookingView | null = raw ? {
    unitPrice: n(raw.unit_price), totalPrice: n(raw.total_price), deposit: n(raw.deposit_amount), balance: n(raw.balance_amount),
    payMethod: label("payment_method"), payPlan: label("payment_plan"), payStatus: label("payment_status"),
    payDue: n(raw.payment_due), payAmount: n(raw.payment_amount), payDate: s(raw.payment_date).replace("T", " "), depositor: s(raw.depositor_name), bankDeadline: s(raw.bank_deadline),
    email: s(raw.customer_email), companions: s(raw.companions), adminMemo: s(raw.admin_memo), refundMemo: s(raw.refund_memo),
    logs: (Array.isArray(raw.status_logs) ? raw.status_logs : []).map((x) => ({ label: s((x as Record<string, unknown>)?.label) || s((x as Record<string, unknown>)?.status), at: s((x as Record<string, unknown>)?.changed_at).replace("T", " ") })).filter((x) => x.label || x.at),
  } : null;
  let arrange: TripArrange | null = null;
  if (arr) {
    const [a, notes, stayNotes] = arr;
    const noteOf = new Map(notes.map((x) => [x.id, x])), stayNoteOf = new Map(stayNotes.map((x) => [x.id, x]));
    arrange = {
      reason: trip.status === "cancelled" ? "cancelled" : !trip.departDate ? "nodate" : a.unlinked ? "unlinked" : "",
      rounds: a.rounds.map((r) => { const x = noteOf.get(r.id); return { ...r, teeOff: x?.teeOff ?? "", memo: x?.memo ?? "", arrange: arrangeOf(x), arrangeDate: x?.arrangeDate ?? "" }; }),
      stays: a.stays.map((r) => { const x = stayNoteOf.get(r.id); return { ...r, memo: x?.memo ?? "", arrange: arrangeOf(x), arrangeDate: x?.arrangeDate ?? "" }; }),
    };
  }
  return { trip, booking, settlement, totals: settlement ? totalsOf(settlement) : null, arrange };
}
