import { nowLocal } from "@/lib/cms/service";
import { recordCollection } from "@/lib/store/collection";

/**
 * 마이페이지의 예약 · 문의 내역 = 회원마다 한 건씩 두는 ‘담은 목록’(`member-links`, id = 회원 id).
 * - 예약 · 문의 기록에는 회원을 적지 않는다. 그래서 회원이 탈퇴하면(또는 관리자가 회원을 지우면) 이 한 건만 지우면 연결이 모두 사라지고,
 *   예약 · 문의 쪽에 카카오 회원번호가 남지 않는다. 목록을 그릴 때도 예약 전체를 훑지 않고 번호로 바로 읽는다.
 * - **휴대폰 번호가 같다는 이유로 잇지 않는다**: 회원의 번호는 본인이 적은 값이라(본인 인증 없음) 남의 번호를 적으면 그 사람의 예약이 보이게 된다.
 *   목록에 들어오는 길은 셋뿐이다 — 로그인한 채 접수한 예약 · 문의(`web` · `consult` · `form`), 예약번호 + 예약자 휴대폰 번호로 가져온 예약(`claim`),
 *   담당자가 관리자 화면에서 담아 준 예약(`staff`).
 * - 문의에는 **접수 때 고객이 적은 값**(여행지 · 희망 출발 · 인원 · 연락 방법 — `InquirySnap`)을 함께 적어 둔다. 문의 기록의 상품내용 · 출발날짜 · 노선은
 *   담당자가 문의관리에서 일하면서 고치는 칸이라(메모가 섞일 수 있다) 고객 화면에 그대로 내보내지 않는다 — 문의 내역은 이 값과 고객이 쓴 글, 진행 상태만 보인다.
 * - 한 예약을 여러 회원이 담을 수 있다(일행). 담는다고 예약 내용이 바뀌지 않는다.
 */
export type BookingVia = "web" | "claim" | "staff";
export type InquiryVia = "consult" | "form";
export interface LinkEntry<V extends string> { id: string; at: string; via: V }
/** 문의를 접수할 때 고객이 폼에 적은 값(짧은 칸만 — 문의 글은 문의 기록에서 읽는다) */
export interface InquirySnap { title: string; region: string; when: string; people: number | null; contact: string; plan: string }
export interface InquiryLink extends LinkEntry<InquiryVia> { snap?: InquirySnap }
export interface MemberLinks { id: string; bookings: LinkEntry<BookingVia>[]; inquiries: InquiryLink[]; updated_at: string }
/** 한 회원이 담을 수 있는 건수. 넘으면 자동으로 담기는 것은 가장 오래된 것을 밀어내고, 직접 가져오기는 거절한다 */
export const LINK_MAX = 100;

const store = () => recordCollection<MemberLinks>("member-links");
const okMember = (id: string) => /^k\d{1,20}$/.test(id);
const BOOKING_VIAS: BookingVia[] = ["web", "claim", "staff"], INQUIRY_VIAS: InquiryVia[] = ["consult", "form"];
const cut = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** 적어 둘 값을 짧게 다듬는다(폼의 칸 길이와 같은 한도 — 긴 글을 여기에 쌓지 않는다) */
export function tidySnap(v: unknown): InquirySnap | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>, people = Number(o.people);
  return { title: cut(o.title, 120), region: cut(o.region, 80), when: cut(o.when, 60), people: Number.isInteger(people) && people > 0 && people < 1000 ? people : null, contact: cut(o.contact, 10), plan: cut(o.plan, 200) };
}
function entries<V extends string>(raw: unknown, vias: V[], withSnap = false): (LinkEntry<V> & { snap?: InquirySnap })[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: (LinkEntry<V> & { snap?: InquirySnap })[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const id = typeof x?.id === "string" ? x.id : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const snap = withSnap ? tidySnap(x.snap) : undefined;
    out.push({ id, at: typeof x.at === "string" ? x.at : "", via: vias.find((v) => v === x.via) ?? vias[0], ...(snap ? { snap } : {}) });
  }
  return out;
}

export async function getLinks(memberId: string): Promise<MemberLinks> {
  const raw = okMember(memberId) ? await store().get(memberId) : null;
  return { id: memberId, bookings: entries(raw?.bookings, BOOKING_VIAS), inquiries: entries(raw?.inquiries, INQUIRY_VIAS, true), updated_at: raw?.updated_at ?? "" };
}

export type LinkResult = "added" | "exists" | "full";
async function add<K extends "bookings" | "inquiries">(memberId: string, kind: K, id: string, via: MemberLinks[K][number]["via"], evict: boolean, snap?: InquirySnap): Promise<LinkResult> {
  if (!okMember(memberId) || !id) return "full";
  const cur = await getLinks(memberId);
  const list = cur[kind] as LinkEntry<string>[];
  if (list.some((x) => x.id === id)) return "exists";
  if (list.length >= LINK_MAX && !evict) return "full";
  const at = nowLocal();
  const next = [{ id, at, via, ...(snap ? { snap } : {}) }, ...list].slice(0, LINK_MAX);
  await store().upsert({ ...cur, [kind]: next, updated_at: at });
  return "added";
}
/** 예약을 담는다. 로그인한 채 접수한 예약(`web`)은 꽉 차 있어도 담고(가장 오래된 것이 빠진다), 가져오기 · 담당자 담기는 꽉 차면 거절한다 */
export const linkBooking = (memberId: string, bookingId: string, via: BookingVia) => add(memberId, "bookings", bookingId, via, via === "web");
export const linkInquiry = (memberId: string, inquiryId: string, via: InquiryVia, snap?: InquirySnap) => add(memberId, "inquiries", inquiryId, via, true, tidySnap(snap));

/** 목록에서 뺀다(예약 · 문의 기록은 그대로). 없던 것이면 false */
export async function unlink(memberId: string, kind: "bookings" | "inquiries", id: string): Promise<boolean> {
  if (!okMember(memberId)) return false;
  const cur = await getLinks(memberId);
  const list = cur[kind] as LinkEntry<string>[];
  if (!list.some((x) => x.id === id)) return false;
  await store().upsert({ ...cur, [kind]: list.filter((x) => x.id !== id), updated_at: nowLocal() });
  return true;
}
/** 회원 탈퇴 · 회원 삭제 때 함께 지운다 */
export const removeLinks = (memberId: string) => (okMember(memberId) ? store().remove(memberId) : Promise.resolve());
