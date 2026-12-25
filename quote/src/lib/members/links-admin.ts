import type { CmsItem } from "@/lib/cms/service";
import { getBooking, normalizeBookingNo } from "@/lib/sgl/bookings";
import { BOOKING_STATE_LABEL, bookingStateOf } from "@/lib/sgl/config";
import { recordCollection } from "@/lib/store/collection";
import { INQUIRY_STATES } from "./labels";
import type { AdminLinks } from "./link-labels";
import { getLinks, linkBooking, unlink, type LinkResult } from "./links";
import { getMember } from "./service";

/**
 * 관리자 화면(고객 › 회원 목록 › 회원 한 명)에서 보는 ‘이 회원이 마이페이지에 담은 예약 · 문의’와 담당자가 예약을 담아 주는 길.
 * 전화 · 상담으로 진행해 담당자가 만든 예약은 회원이 로그인한 채 접수한 것이 아니라 저절로 담기지 않는다 —
 * 회원이 예약번호로 직접 가져오거나, 본인임을 확인한 담당자가 여기서 담아 준다(담는 순간부터 그 회원이 예약 내용을 본다).
 */
const s = (v: unknown) => (v == null ? "" : String(v));
export async function adminLinksOf(memberId: string): Promise<AdminLinks> {
  const links = await getLinks(memberId);
  const inq = recordCollection<CmsItem>("cms-inquiries");
  const [bs, qs] = await Promise.all([
    Promise.all(links.bookings.map((l) => getBooking(l.id).catch(() => null))),
    Promise.all(links.inquiries.map((l) => inq.get(l.id).catch(() => null))),
  ]);
  return {
    bookings: links.bookings.map((l, i) => {
      const b = bs[i];
      return { id: l.id, at: l.at, via: l.via, missing: !b, title: b ? s(b.product_title) : "", when: b ? s(b.date) : "", status: b ? BOOKING_STATE_LABEL[bookingStateOf(b)] : "" };
    }),
    inquiries: links.inquiries.map((l, i) => {
      const q = qs[i];
      return { id: l.id, at: l.at, via: l.via, missing: !q, title: q ? s(q.product_title) || s(q.region) : "", when: q ? s(q.depart_date) || s(q.depart_text) : "", status: q ? (INQUIRY_STATES[s(q.status)] ?? INQUIRY_STATES.new).label : "" };
    }),
  };
}

export class MemberLinkError extends Error { constructor(public status: number, message: string) { super(message); } }
/** 담당자가 예약번호로 예약을 회원의 내역에 담는다. 회원 · 예약이 실제로 있는지 본다 */
export async function staffLinkBooking(memberId: string, no: string): Promise<LinkResult> {
  if (!(await getMember(memberId))) throw new MemberLinkError(404, "회원을 찾지 못했습니다");
  const b = await getBooking(normalizeBookingNo(no));
  if (!b) throw new MemberLinkError(404, "그 예약번호의 예약이 없습니다. 예약 목록의 예약번호를 그대로 적어 주세요");
  const r = await linkBooking(memberId, b.id, "staff");
  if (r === "full") throw new MemberLinkError(409, "이 회원의 내역에 더 담을 수 없습니다(100건)");
  return r;
}
export const staffUnlink = (memberId: string, kind: "bookings" | "inquiries", id: string) => unlink(memberId, kind, id);
