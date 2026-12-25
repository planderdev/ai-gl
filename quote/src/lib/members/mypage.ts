import type { CmsItem } from "@/lib/cms/service";
import { memberAccess } from "@/lib/sgl/access";
import { bookingPath, getBooking, type SglBooking } from "@/lib/sgl/bookings";
import { findPackage, loadCatalog } from "@/lib/sgl/catalog";
import { BOOKING_STATE_LABEL, bookingStateOf, diffDays, PAY_METHOD_LABEL, todayKstIso, won, type BookingState, type PayMethod } from "@/lib/sgl/config";
import { recordCollection } from "@/lib/store/collection";
import { getLinks, linkBooking, linkInquiry, type BookingVia, type InquirySnap, type InquiryVia } from "./links";
import { INQUIRY_STATES, type InquiryState } from "./labels";
import { currentMember, sameOrigin, type Member } from "./service";

/**
 * 마이페이지에 보여 줄 예약 · 문의. 회원이 담은 목록(`links.ts`)의 번호로 기록을 읽어 **고객에게 보여도 되는 칸만** 골라 낸다.
 * - 예약: 상품 이름 · 일정 · 인원 · 총 금액 · 상태와 예약 화면 주소(열람 토큰 포함). 운영 메모 · PG 키 · 동의 기록 · 유입 경로는 싣지 않는다.
 * - 문의: 접수일 · 고객이 적은 내용 · 진행 단계. 담당자 비고(`admin_memo`) · 보류 사유 · 확정 메모 · 견적 · 결제 · 이력은 싣지 않는다.
 * 지워진 예약 · 문의의 번호는 조용히 건너뛴다(목록에서 빼지는 않는다 — 다음에 읽을 때도 건너뛴다).
 */
export interface MyBooking {
  no: string; href: string; title: string; region: string; image: string;
  state: BookingState; label: string; note: string;
  date: string; returnDate: string; people: number; total: number;
  /** upcoming 출발 전(출발일 미정 포함) · past 다녀온 여행 · closed 취소 · 환불 */
  phase: "upcoming" | "past" | "closed";
  /** 출발까지 남은 날(오늘 0). 출발일이 없거나 지났으면 null */
  dday: number | null;
  via: BookingVia;
}
export interface MyInquiry {
  key: string; at: string; via: InquiryVia; title: string; region: string; when: string; people: number | null; plan: string;
  contact: string; message: string; state: InquiryState; label: string; hint: string;
}

const s = (v: unknown) => (v == null ? "" : String(v));
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function noteOf(b: SglBooking, state: BookingState): string {
  if (state === "pending") {
    if (b.payment_method === "bank") return `입금 대기 ${won(b.payment_due || b.total_price)}${b.bank_deadline ? ` · ${b.bank_deadline}까지` : ""}`;
    if (b.payment_method === "onsite") return "현장 결제 신청 · 담당자가 연락드립니다";
    return "결제 수단을 골라 주세요";
  }
  if (state === "paid" || state === "confirmed") {
    const balance = Math.max(0, b.total_price - b.payment_amount);
    const method = b.payment_method ? PAY_METHOD_LABEL[b.payment_method as PayMethod] ?? "" : "";
    return balance > 0 ? `잔금 ${won(balance)}` : method ? `${method} 완료` : "";
  }
  return "";
}

export async function myBookings(memberId: string): Promise<MyBooking[]> {
  const links = (await getLinks(memberId)).bookings;
  if (!links.length) return [];
  const [catalog, records] = await Promise.all([loadCatalog().catch(() => null), Promise.all(links.map((l) => getBooking(l.id).catch(() => null)))]);
  const today = todayKstIso();
  const out: MyBooking[] = [];
  records.forEach((b, i) => {
    if (!b) return;
    const state = bookingStateOf(b), date = isDay(s(b.date)) ? s(b.date) : "", returnDate = isDay(s(b.return_date)) ? s(b.return_date) : "";
    const closed = state === "cancelled" || state === "refunded";
    const left = date ? diffDays(today, date) : null;
    // 돌아오는 날까지는 ‘다가오는 여행’에 둔다(여행 중)
    const over = date ? diffDays(today, returnDate || date) < 0 : false;
    const pkg = catalog ? findPackage(catalog, s(b.product_group_id)) : null;
    out.push({
      no: b.id, href: bookingPath(b.id), title: s(b.product_title) || "골프여행 예약", region: pkg?.region ?? s(b.region), image: pkg?.image ?? "",
      state, label: BOOKING_STATE_LABEL[state], note: noteOf(b, state),
      date, returnDate, people: Number(b.people) || 0, total: Number(b.total_price) || 0,
      phase: closed ? "closed" : over ? "past" : "upcoming", dday: !closed && left != null && left >= 0 ? left : null, via: links[i].via,
    });
  });
  const rank = { upcoming: 0, past: 1, closed: 2 } as const;
  return out.sort((a, b) => rank[a.phase] - rank[b.phase]
    || (a.phase === "upcoming" ? (a.date || "9999").localeCompare(b.date || "9999") : (b.date || "").localeCompare(a.date || "")));
}

const inquiries = () => recordCollection<CmsItem>("cms-inquiries");
/**
 * 문의 내역. 여행지 · 희망 출발 · 인원 · 연락 방법은 **접수 때 고객이 적은 값**(목록에 함께 적어 둔 `snap`)으로 보이고, 문의 기록에서는
 * 고객이 쓴 글(`message` — 담당자가 고치지 않는 칸) · 접수일 · 진행 상태만 읽는다. 문의 기록의 상품내용 · 출발날짜 · 노선 · 비고 · 확정 내용은
 * 담당자가 일하면서 고치는 칸이라 고객 화면에 내보내지 않는다. 문의 기록이 지워졌으면 그 줄은 보이지 않는다.
 */
export async function myInquiries(memberId: string): Promise<MyInquiry[]> {
  const links = (await getLinks(memberId)).inquiries;
  if (!links.length) return [];
  const records = await Promise.all(links.map((l) => inquiries().get(l.id).catch(() => null)));
  const out: MyInquiry[] = [];
  records.forEach((q, i) => {
    if (!q) return;
    const st = INQUIRY_STATES[s(q.status)] ?? INQUIRY_STATES.new;
    const snap = links[i].snap;
    out.push({
      key: `q${i}`, at: s(q.created_at).slice(0, 10), via: links[i].via,
      title: snap?.title || (snap?.region ? `${snap.region} 골프여행 문의` : "골프여행 상담 문의"), region: snap?.region ?? "",
      when: snap?.when ?? "", people: snap?.people ?? null, plan: snap?.plan ?? "",
      contact: snap?.contact === "kakao" ? "카카오톡" : snap?.contact === "phone" ? "전화" : "", message: s(q.message), state: st.state, label: st.label, hint: st.hint,
    });
  });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * 접수 API(예약 · 상담 · 문의폼)가 쓰는 ‘지금 로그인한 회원’. 회원 로그인이 이 요청에 열려 있을 때만 알아본다(닫혀 있으면 쿠키가 남아 있어도 잇지 않는다).
 * 로그인하지 않은 접수가 대부분이므로 쿠키가 없으면 저장소를 읽지 않는다(`currentMember`).
 */
export async function sessionMember(): Promise<Member | null> {
  const me = await currentMember();
  return me && (await memberAccess()).allowed ? me : null;
}
/** 예약 · 상담 폼에 미리 채울 값(로그인한 회원 자신의 이름 · 휴대폰 번호). 폼의 props 로 내려가므로 이 두 칸만 넘긴다 */
export async function formMember(): Promise<{ name: string; phone: string } | null> {
  const me = await sessionMember();
  return me ? { name: me.name, phone: me.phone } : null;
}
/**
 * 접수가 끝난 뒤 그 예약 · 문의를 로그인한 회원의 목록에 담는다. 실패해도 접수는 성공이어야 하므로 오류를 삼키고 종류만 적는다(이름 · 연락처 · 번호를 적지 않는다).
 * 쿠키로 사람을 알아보는 일이라 같은 사이트에서 온 요청일 때만 담는다(다른 사이트가 보낸 접수는 접수만 되고 담기지 않는다).
 * 문의에는 고객이 폼에 적은 값(`snap`)을 함께 넘긴다 — 문의 내역은 그 값으로 그린다.
 */
export async function rememberForMember(req: Request, kind: "booking" | "consult" | "form", id: string, snap?: InquirySnap): Promise<void> {
  try {
    if (!sameOrigin(req)) return;
    const me = await sessionMember();
    if (!me) return;
    if (kind === "booking") await linkBooking(me.id, id, "web");
    else await linkInquiry(me.id, id, kind, snap);
  } catch (e) { console.error("[sgl/member] 내역에 담지 못했습니다", kind, e instanceof Error ? e.name : "error"); }
}
