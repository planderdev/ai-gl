import type { Settlement } from "@/types";
import { collectionById } from "@/lib/cms/schema";
import { listItems, type CmsItem } from "@/lib/cms/service";
import { products } from "@/lib/products/service";
import { listSettlements } from "@/lib/settlements/service";
import { addDays } from "@/lib/pricing/date";
import type { FlowProgress } from "@/lib/inquiries/flow";
import { ledgerHref, progressFrom } from "./labels";

/**
 * 행사(Trip) = 예약 한 건을 예약관리(cms-bookings)와 정산(settlements) 양쪽에서 모아 본 것.
 * 예약 현황·실적·라운딩·고객 분석·대시보드가 같은 목록을 쓴다. 읽기만 하고 저장하지 않는다.
 * - 예약에 정산이 붙어 있으면 판매금액·입금액은 정산 값(입금 내역 합계)을 쓴다.
 * - 정산 등록으로 직접 만든 건(예약 없음)도 한 줄로 들어온다.
 */
export type TripStatus = "pending" | "paid" | "confirmed" | "cancelled";
export const TRIP_STATUS_LABEL: Record<TripStatus, string> = { pending: "결제대기", paid: "결제완료", confirmed: "예약확정", cancelled: "취소" };
export const TRIP_STATUS_CHIP: Record<TripStatus, string> = { pending: "admin-chip admin-chip--warning", paid: "admin-chip", confirmed: "admin-chip admin-chip--success", cancelled: "admin-chip admin-chip--danger" };
export const TRIP_STATUSES: TripStatus[] = ["pending", "paid", "confirmed", "cancelled"];

export interface Trip {
  key: string; // 예약번호 또는 정산 id
  code: string; // 화면에 보이는 번호(예약번호 · 정산번호)
  bookingId?: string;
  settlementId?: string;
  settlementCode?: string;
  customerName: string;
  phone: string;
  productId?: string;
  productName: string;
  region: string;
  departDate: string; // 없으면 ""
  returnDate: string;
  nights: number;
  people: number;
  saleAmount: number;
  paidAmount: number;
  receivable: number; // 미수 = 판매 − 입금(취소 건은 0)
  status: TripStatus;
  bookedAt: string; // 예약일 YYYY-MM-DD
  cancelDate: string;
  /**
   * 취소일을 어디서 알았는가: field = 예약의 ‘취소일’ 칸, log = 상태 변경 이력의 취소 기록(상태를 취소로 바꾼 날),
   * updated = 수정일(추정 — 취소 뒤에 다른 칸을 고쳐도 바뀌므로 환불 계산에는 쓰지 않는다)
   */
  cancelDateFrom: "" | "field" | "log" | "updated";
  cancelReason: string;
  refundStatus: "none" | "requested" | "done";
  refundAmount: number;
  refundDate: string;
  channel: string; // 접수 경로
  manager: string;
  requestNote: string;
  href: string; // 상세 화면(예약 수정 · 정산 상세)
  /** 예약 한 건의 화면: 예약 정보 + 그 안의 정산 */
  ledgerHref: string;
  /** 문의 진행에서 만든 예약이면 그 문의 id 와 진행 체크(선금 · 항공 · 현지 · 확정서 · 잔금) */
  inquiryId?: string;
  progress: FlowProgress | null;
}

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => Number(v) || 0;
const DAY = /^\d{4}-\d{2}-\d{2}/;
const day = (v: unknown) => (DAY.test(s(v)) ? s(v).slice(0, 10) : "");
const CHANNEL: Record<string, string> = { "sgl-web": "고객 사이트", admin: "관리자 등록", manual: "관리자 등록", inquiry: "문의 진행" };
const channelOf = (b: CmsItem) => { const base = CHANNEL[s(b.source)] ?? (s(b.source) || "관리자 등록"); const utm = s(b.utm_source); return utm ? `${base} · ${utm}` : base; };
const statusOf = (v: unknown): TripStatus => (["pending", "paid", "confirmed", "cancelled"].includes(s(v)) ? (s(v) as TripStatus) : "pending");
const refundOf = (v: unknown): Trip["refundStatus"] => (s(v) === "requested" || s(v) === "done" ? (s(v) as Trip["refundStatus"]) : "none");
/** 상태 변경 이력에 남은 마지막 취소 기록의 날짜(없으면 "") */
const cancelLogDay = (logs: unknown) => (Array.isArray(logs) ? logs : []).filter((x) => s((x as Record<string, unknown>)?.status) === "cancelled").map((x) => day((x as Record<string, unknown>).changed_at)).filter(Boolean).at(-1) ?? "";
/** 취소일과 그 출처. 믿는 순서: 취소일 칸 → 상태 변경 이력 → 수정일(추정) */
function cancelDayOf(b: CmsItem, status: TripStatus): Pick<Trip, "cancelDate" | "cancelDateFrom"> {
  const field = day(b.cancel_date);
  if (field) return { cancelDate: field, cancelDateFrom: "field" };
  if (status !== "cancelled") return { cancelDate: "", cancelDateFrom: "" };
  const logged = cancelLogDay(b.status_logs);
  if (logged) return { cancelDate: logged, cancelDateFrom: "log" };
  const updated = day(b.updated_at);
  return { cancelDate: updated, cancelDateFrom: updated ? "updated" : "" };
}

function fromBooking(b: CmsItem, st: Settlement | undefined, regionOf: Map<string, string>): Trip {
  const status = statusOf(b.status);
  const depart = day(b.date), nights = st?.nights ?? n(b.nights);
  const sale = st ? st.saleAmount : n(b.total_price);
  const paid = st ? st.paidAmount : n(b.payment_amount);
  return {
    key: b.id, code: b.id, bookingId: b.id, settlementId: st?.id, settlementCode: st?.code,
    customerName: s(b.customer_name), phone: s(b.customer_phone), productId: s(b.product_id) || undefined, productName: st?.productName || s(b.product_title),
    region: st?.region || regionOf.get(s(b.product_id)) || s(b.region), departDate: depart, returnDate: day(b.return_date) || (depart ? addDays(depart, nights) : ""), nights, people: n(b.people),
    saleAmount: sale, paidAmount: paid, receivable: status === "cancelled" ? 0 : sale - paid, status,
    bookedAt: day(b.created_at), ...cancelDayOf(b, status), cancelReason: s(b.cancel_reason),
    refundStatus: refundOf(b.refund_status), refundAmount: n(b.refund_amount), refundDate: day(b.refund_date),
    channel: channelOf(b), manager: st?.manager ?? "", requestNote: s(b.request_note), href: `/mng/cms/bookings/${encodeURIComponent(b.id)}`,
    ledgerHref: ledgerHref(b.id), inquiryId: s(b.inquiry_id) || undefined, progress: s(b.inquiry_id) ? progressFrom(b.flow_progress) : null,
  };
}
function fromSettlement(st: Settlement): Trip {
  return {
    key: st.id, code: st.code, settlementId: st.id, settlementCode: st.code, customerName: st.customerName, phone: "", productId: st.productId, productName: st.productName, region: st.region,
    departDate: st.departDate, returnDate: st.returnDate, nights: st.nights, people: st.people, saleAmount: st.saleAmount, paidAmount: st.paidAmount, receivable: st.saleAmount - st.paidAmount,
    status: "confirmed", bookedAt: st.createdAt.slice(0, 10), cancelDate: "", cancelDateFrom: "", cancelReason: "", refundStatus: "none", refundAmount: 0, refundDate: "",
    channel: "정산 직접 등록", manager: st.manager ?? "", requestNote: "", href: `/mng/settlements/${st.id}`, ledgerHref: ledgerHref(st.id), progress: null,
  };
}

/**
 * 예약 + 정산 → 행사 목록(출발일 빠른 순, 날짜 없는 건은 뒤로). 조회 화면은 한쪽을 읽지 못해도 나머지로 연다.
 * 이 목록으로 계산한 값을 **저장**할 때는 `strict` 로 읽는다 — 읽지 못한 쪽을 없는 것으로 보고 줄어든 값을 적지 않게 던진다.
 */
export async function listTrips(opts: { strict?: boolean } = {}): Promise<Trip[]> {
  const orEmpty = <T,>(label: string, p: Promise<T[]>): Promise<T[]> => (opts.strict ? p : p.catch((e) => { console.error(`[trips] ${label} 읽지 못했습니다`, e); return []; }));
  const [bookings, settlements, sheets] = await Promise.all([
    orEmpty("예약을", listItems(collectionById("bookings")!)),
    orEmpty("정산을", listSettlements()),
    orEmpty("여행상품을", products().list()),
  ]);
  const regionOf = new Map(sheets.map((p) => [p.id, p.region]));
  const byBooking = new Map(settlements.filter((x) => x.bookingId).map((x) => [x.bookingId!, x]));
  const ids = new Set(bookings.map((b) => b.id));
  const trips = [...bookings.map((b) => fromBooking(b, byBooking.get(b.id), regionOf)), ...settlements.filter((x) => !x.bookingId || !ids.has(x.bookingId)).map(fromSettlement)];
  return trips.sort((a, b) => (a.departDate || "9999").localeCompare(b.departDate || "9999") || a.code.localeCompare(b.code));
}

export interface TripSummary { key: string; count: number; people: number; sale: number; paid: number; receivable: number; cancelCount: number; cancelSale: number; refund: number }
/** keyOf 로 묶은 합계. 취소 건은 건수·인원·판매에서 빼고 취소 칸에만 센다 */
export function summarizeTrips(list: Trip[], keyOf: (t: Trip) => string): TripSummary[] {
  const by = new Map<string, TripSummary>();
  for (const t of list) {
    const k = keyOf(t);
    const g = by.get(k) ?? { key: k, count: 0, people: 0, sale: 0, paid: 0, receivable: 0, cancelCount: 0, cancelSale: 0, refund: 0 };
    if (t.status === "cancelled") { g.cancelCount++; g.cancelSale += t.saleAmount; g.refund += t.refundAmount; }
    else { g.count++; g.people += t.people; g.sale += t.saleAmount; g.paid += t.paidAmount; g.receivable += t.receivable; }
    by.set(k, g);
  }
  return [...by.values()].sort((a, b) => a.key.localeCompare(b.key, "ko"));
}
export const totalTrips = (list: Trip[]) => summarizeTrips(list, () => "합계")[0] ?? { key: "합계", count: 0, people: 0, sale: 0, paid: 0, receivable: 0, cancelCount: 0, cancelSale: 0, refund: 0 };
