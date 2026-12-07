import type { Inquiry, InquiryFlow, SettlementReceipt } from "@/types";
import { nowLocal } from "@/lib/cms/service";
import { customerOnBookingSaved } from "@/lib/customers/analysis";
import { products } from "@/lib/products/service";
import { createSettlement, listSettlements, updateSettlement } from "@/lib/settlements/service";
import { newBookingNo, type SglBooking } from "@/lib/sgl/bookings";
import { recordCollection } from "@/lib/store/collection";
import { PAY_KIND_LABEL, isIsoDay, nightsOf, paySummary, progressOf } from "./flow";
import { viewOf } from "./parse";

/**
 * 문의 → 예약 · 정산 연결. 입금이 처음 확인되면 예약(예약 목록 `cms-bookings`, 접수 경로 `inquiry`)을 만들고, 그 뒤로는 금액 · 일정 · 진행 체크를 문의 진행에 맞춘다.
 * - ‘투어 생성’ 단계를 따로 두지 않는다: 결제가 확인된 문의가 곧 예약이다. 입금 확인 전에는 예약을 만들지 않는다.
 * - 문의에서 만든 예약의 상태 · 금액은 **문의 진행이 정한다**(입금 있음 → 결제완료, 출발 확정 → 예약확정). 예약 목록에서 ‘취소’로 바꾼 예약은 상태를 되돌리지 않는다.
 * - 예약에 정산을 붙인다(출발일 · 인원이 있을 때). 입금 확인한 결제는 정산의 입금 내역에 한 건씩(`rc_iq_…`) 넣고, 확인을 되돌리면 뺀다. 마감된 정산은 건드리지 않는다.
 * - 고객 사이트 예약을 정산으로 만드는 `syncPaidBookings` 는 이 예약(`source: inquiry`)을 건너뛴다 — 입금 줄을 두 번 넣지 않으려고.
 * 실패해도 문의 쪽 동작(입금 확인 · 단계 넘기기)은 성공해야 하므로, 부르는 쪽(`flow-service.ts`)이 오류를 잡아 이력에 적는다. 로그에 이름 · 연락처를 남기지 않는다.
 */
const bookings = () => recordCollection<SglBooking>("cms-bookings");
const STATUS_LOG_LABEL: Record<SglBooking["status"], string> = { pending: "결제대기", paid: "결제완료", confirmed: "예약확정", cancelled: "취소" };
const RECEIPT_PREFIX = "rc_iq_";

export interface BookingSync { bookingId?: string; created: boolean; settlementCode?: string; notes: string[] }
export async function syncBooking(q: Inquiry, f: InquiryFlow, today: string): Promise<BookingSync> {
  const s = paySummary(f), notes: string[] = [];
  const cur = f.bookingId ? await bookings().get(f.bookingId) : null;
  if (f.bookingId && !cur) return { bookingId: f.bookingId, created: false, notes: [`연결된 예약(${f.bookingId})이 예약 목록에 없어 맞추지 못했습니다`] };
  if (!cur && s.paid <= 0) return { created: false, notes };

  const paid = f.payments.filter((p) => p.status === "paid").sort((a, b) => (a.paidDate ?? "").localeCompare(b.paidDate ?? ""));
  const last = paid.at(-1);
  const product = f.productId ? await products().get(f.productId).catch(() => null) : null;
  const region = product?.region || viewOf(q, today).destinations[0] || "";
  const departDate = isIsoDay(f.departDate) ? f.departDate : "";
  const status: SglBooking["status"] = cur?.status === "cancelled" ? "cancelled" : q.status === "confirmed" ? "confirmed" : s.paid > 0 ? "paid" : "pending";
  const customerName = f.bookerName || q.name;
  const at = nowLocal();
  const fields = {
    product_id: product?.id ?? "", product_title: f.title || q.productText, region,
    date: departDate, return_date: isIsoDay(f.returnDate) ? f.returnDate : "", nights: nightsOf(f), people: f.people,
    unit_price: f.people > 0 ? Math.round(s.total / f.people) : 0, total_price: s.total,
    deposit_amount: f.payments.find((p) => p.kind === "deposit" && p.status !== "cancelled")?.amount ?? 0, balance_amount: s.unpaid,
    status, payment_method: last ? last.method : (cur?.payment_method ?? "bank"), payment_plan: s.total > 0 && s.unpaid === 0 ? "full" : "deposit",
    payment_status: s.paid > 0 ? "paid" : "pending", payment_due: s.requested, payment_amount: s.paid, payment_date: last?.paidDate ?? "",
    customer_name: customerName, customer_phone: f.bookerPhone || q.phone || "", companions: f.travelers.map((t) => t.nameKo).filter(Boolean).join(", "),
    inquiry_id: q.id, flow_progress: progressOf(q, f), updated_at: at,
  } as const;

  let booking: SglBooking | null = null, created = false;
  if (cur) {
    const logs = cur.status !== status ? [...(Array.isArray(cur.status_logs) ? cur.status_logs : []), { status, label: `${STATUS_LOG_LABEL[status]} (문의 진행)`, changed_at: at.slice(0, 16) }] : cur.status_logs;
    booking = await bookings().upsert({ ...cur, ...fields, status_logs: logs } as SglBooking);
  } else {
    for (let attempt = 0; attempt < 5 && !booking; attempt++) {
      const b = {
        id: newBookingNo(), product_group_id: "", customer_email: "", request_note: "", depositor_name: "", bank_deadline: "",
        pg_order_id: "", pg_order_amount: 0, pg_payment_key: "", pg_receipt_url: "", cancel_reason: "", cancel_date: "", refund_status: "none", refund_amount: 0, refund_date: "", refund_memo: "",
        admin_memo: "문의 진행에서 입금이 확인되어 자동으로 만든 예약입니다. 금액 · 일정 · 상태는 문의 진행 화면에서 고칩니다.",
        status_logs: [{ status, label: `${STATUS_LOG_LABEL[status]} (문의 결제 확인 · 예약 생성)`, changed_at: at.slice(0, 16) }],
        source: "inquiry", created_at: at, ...fields,
      } as unknown as SglBooking;
      if (await bookings().createIfAbsent(b)) { booking = b; created = true; }
    }
    if (!booking) throw new Error("예약번호를 만들지 못했습니다");
  }
  // 예약확정이 된 예약의 예약자를 고객 목록에 넣는다(실패해도 예약은 그대로)
  if ((cur?.status ?? "") !== booking.status) await customerOnBookingSaved(cur, booking, today).catch((e) => { console.error("[flow-booking] 고객 등록 실패", booking?.id, String((e as Error)?.message ?? e).slice(0, 120)); });

  // 정산: 예약에 붙은 정산을 찾고, 없으면 만든다(출발일 · 인원이 있어야 정산번호를 매길 수 있다)
  let st = (await listSettlements()).find((x) => x.bookingId === booking.id) ?? null;
  if (!st && status !== "cancelled" && s.paid > 0) {
    if (!departDate || f.people < 1) notes.push("출발일 · 인원을 넣으면 이 예약의 정산이 만들어집니다");
    else st = await createSettlement({ ...(product ? { productId: product.id } : { productName: f.title || q.productText, region, nights: nightsOf(f) }), customerName, departDate, people: f.people, saleAmount: s.total, bookingId: booking.id, ...(f.assignees.quote ? { manager: f.assignees.quote } : {}) });
  }
  if (st) {
    const want: SettlementReceipt[] = paid.map((p) => ({ id: `${RECEIPT_PREFIX}${p.id}`, date: p.paidDate ?? today, amount: p.amount, method: p.method === "card" ? "card" : "bank", memo: `${PAY_KIND_LABEL[p.kind]} · 문의 결제 확인` }));
    const mine = st.receipts.filter((r) => r.id.startsWith(RECEIPT_PREFIX));
    const key = (list: SettlementReceipt[]) => JSON.stringify(list.map((r) => [r.id, r.date, r.amount, r.method ?? "", r.memo ?? ""]).sort());
    const head = st.confirmed ? {} : { ...(st.saleAmount !== s.total ? { saleAmount: s.total } : {}), ...(f.people > 0 && st.people !== f.people ? { people: f.people } : {}), ...(st.customerName !== customerName ? { customerName } : {}) };
    if (key(mine) !== key(want) || Object.keys(head).length) {
      if (st.closed) notes.push(`정산 ${st.code} 이 마감되어 입금 내역 · 금액을 맞추지 못했습니다`);
      else await updateSettlement(st.id, { ...head, ...(key(mine) !== key(want) ? { receipts: [...st.receipts.filter((r) => !r.id.startsWith(RECEIPT_PREFIX)), ...want] } : {}) }, null);
    }
  }
  return { bookingId: booking.id, created, settlementCode: st?.code, notes };
}
