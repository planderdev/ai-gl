import type { BankDeposit, ExpenseVoucher, Inquiry, Settlement } from "@/types";
import { depositState } from "@/lib/deposits/labels";
import { isOpenInquiry, OPEN_STATUS } from "@/lib/inquiries/parse";
import { hrefOf, inPeriod, shiftDays } from "@/lib/period";
import { payablesOf } from "@/lib/settlements/calc";
import { needsRefund } from "./labels";
import type { Trip } from "./service";

/**
 * 대시보드(종합 예약 현황)용 집계 — 순수 함수. 행사(Trip) 목록을 읽기만 하고 금액을 새로 계산하지 않는다.
 * 취소 건은 모든 집계에서 뺀다.
 */

/** 미수 현황의 구분: 미수 · 과납 · 완납 · 판매금액 없음(판매금액을 아직 적지 않아 완납으로 세지 않는 정산) */
export type ReceivableKind = "due" | "over" | "done" | "nosale";
export const receivableLeft = (s: Pick<Settlement, "saleAmount" | "paidAmount">) => s.saleAmount - s.paidAmount;
export function receivableKindOf(s: Pick<Settlement, "saleAmount" | "paidAmount">): ReceivableKind {
  const left = receivableLeft(s);
  return left > 0 ? "due" : left < 0 ? "over" : s.saleAmount > 0 ? "done" : "nosale";
}

/** 결제를 기다리는 예약을 세는 기간(예약일 기준 최근 1년). 머리줄 알림과 첫 화면이 같은 기간 · 같은 주소를 쓴다 */
export const pendingWindow = (today: string) => ({ from: shiftDays(today, -365), to: today });
export const pendingBookings = (trips: Trip[], today: string) => trips.filter((t) => t.status === "pending" && inPeriod(t.bookedAt, pendingWindow(today)));
export const pendingHref = (today: string) => hrefOf("/mng/bookings/status", { basis: "booked", ...pendingWindow(today), status: "pending" });

/** 오늘의 할 일 한 줄. n 이 null 이면 그 자료를 읽지 못한 것이다(0건으로 보이지 않게 한다) */
export interface Todo { key: string; label: string; n: number | null; unit: string; href: string; icon: string }
/** 읽지 못한 자료는 null 로 넘긴다 */
export interface TodoSource {
  today: string;
  trips: Trip[] | null;
  inquiries: Pick<Inquiry, "status">[] | null;
  settlements: Settlement[] | null;
  vouchers: Pick<ExpenseVoucher, "status">[] | null;
  deposits: BankDeposit[] | null;
}
/**
 * 오늘의 할 일. **센 조건과 눌러서 열리는 목록의 조건이 같아야 한다** — 줄마다 건수와 주소를 함께 만들고, 기간이 있으면 주소에 싣는다.
 * 목록 화면의 기본 조건을 바꾸면 여기 주소도 함께 고친다(문의관리 `status=open`, 예약 현황 기간, 미수 현황 기간 · 구분, 환불 현황 `state=todo`, 지급 내역 `status=requested`, 지출결의서 `status=…`, 은행 입금의 기본 ‘연결할 입금’).
 */
export function todoList(src: TodoSource): Todo[] {
  const { today, trips, inquiries, settlements, vouchers, deposits } = src;
  const soon = shiftDays(today, 7), due = shiftDays(today, 14);
  const count = <T,>(list: T[] | null, keep: (x: T) => boolean) => (list ? list.filter(keep).length : null);
  return [
    { key: "inquiries", label: "확정 전 문의(상담 · 견적)", n: count(inquiries, isOpenInquiry), unit: "건", href: hrefOf("/mng/inquiries", { status: OPEN_STATUS }), icon: "ri-customer-service-2-line" },
    { key: "pending", label: "결제를 기다리는 예약", n: trips ? pendingBookings(trips, today).length : null, unit: "건", href: pendingHref(today), icon: "ri-time-line" },
    { key: "depart", label: "7일 안에 출발하는 예약", n: count(trips, (t) => t.status !== "cancelled" && inPeriod(t.departDate, { from: today, to: soon })), unit: "건", href: hrefOf("/mng/bookings/status", { from: today, to: soon, status: "active" }), icon: "ri-flight-takeoff-line" },
    // 미수 현황과 같은 기준(정산의 판매금액 − 입금 합계)으로 센다. 정산이 아직 없는 예약은 미수 현황에도 없다
    { key: "receivable", label: "출발 14일 안인데 미수가 남은 정산", n: count(settlements, (s) => inPeriod(s.departDate, { from: today, to: due }) && receivableKindOf(s) === "due"), unit: "건", href: hrefOf("/mng/settlements/receivables", { from: today, to: due }), icon: "ri-error-warning-line" },
    { key: "refund", label: "환불할 취소 예약", n: count(trips, needsRefund), unit: "건", href: hrefOf("/mng/settlements/refunds", { state: "todo" }), icon: "ri-refund-2-line" },
    { key: "payable", label: "지급요청한 지급 항목", n: settlements ? payablesOf(settlements).filter((p) => p.line.payStatus === "requested").length : null, unit: "줄", href: hrefOf("/mng/settlements/payables", { status: "requested" }), icon: "ri-send-plane-line" },
    { key: "submitted", label: "결재를 기다리는 결의서", n: count(vouchers, (v) => v.status === "submitted"), unit: "장", href: hrefOf("/mng/expenses", { status: "submitted" }), icon: "ri-file-paper-2-line" },
    { key: "approved", label: "지급을 기다리는 결의서", n: count(vouchers, (v) => v.status === "approved"), unit: "장", href: hrefOf("/mng/expenses", { status: "approved" }), icon: "ri-bank-card-line" },
    { key: "deposit", label: "정산과 연결할 은행 입금", n: count(deposits, (d) => ["open", "partial"].includes(depositState(d))), unit: "건", href: "/mng/deposits", icon: "ri-bank-line" },
  ];
}

export interface MonthPoint { ym: string; month: number; count: number; people: number; sale: number; receivable: number }

/** 그 해 1~12월의 출발 건수·인원·판매금액·미수(출발일 기준) */
export function monthlyDepartures(trips: Trip[], year: string): MonthPoint[] {
  const points: MonthPoint[] = Array.from({ length: 12 }, (_, i) => ({ ym: `${year}-${String(i + 1).padStart(2, "0")}`, month: i + 1, count: 0, people: 0, sale: 0, receivable: 0 }));
  for (const t of trips) {
    if (t.status === "cancelled" || !t.departDate.startsWith(`${year}-`)) continue;
    const p = points[Number(t.departDate.slice(5, 7)) - 1];
    if (!p) continue;
    p.count++; p.people += t.people; p.sale += t.saleAmount; p.receivable += Math.max(0, t.receivable);
  }
  return points;
}

export interface TripCount { count: number; people: number }
const countOf = (list: Trip[]): TripCount => ({ count: list.length, people: list.reduce((a, t) => a + t.people, 0) });

/** 예약일이 from~to 에 드는 예약(오늘·이번 달·올해 예약 인원) */
export const bookedBetween = (trips: Trip[], from: string, to: string): TripCount =>
  countOf(trips.filter((t) => t.status !== "cancelled" && !!t.bookedAt && t.bookedAt >= from && t.bookedAt <= to));

/** 오늘 출발 · 오늘 귀국 · 여행 중(출발했고 아직 돌아오지 않은 예약) */
export function todayMoves(trips: Trip[], today: string): { depart: TripCount; back: TripCount; away: TripCount } {
  const live = trips.filter((t) => t.status !== "cancelled" && !!t.departDate);
  return {
    depart: countOf(live.filter((t) => t.departDate === today)),
    back: countOf(live.filter((t) => t.returnDate === today)),
    away: countOf(live.filter((t) => t.departDate <= today && !!t.returnDate && t.returnDate >= today)),
  };
}

/** 눈금 최댓값을 보기 좋은 수로 올린다(0 → 1) */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 4, 5, 10]) if (v <= m * pow) return m * pow;
  return 10 * pow;
}
