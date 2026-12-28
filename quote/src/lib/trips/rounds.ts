import type { ArrangeStatus, Product, QuoteContext, RoundNote, StayNote } from "@/types";
import { computeRow } from "@/lib/pricing/engine";
import { buildContext, products } from "@/lib/products/service";
import { collection, nowIso, type Collection } from "@/lib/store/collection";
import { arrangeOf } from "./labels";
import type { Trip } from "./service";

/**
 * 라운딩·숙박 현황 — 예약의 출발일을 여행상품 일정에 대입해 날짜별 골프장·호텔을 뽑는다(읽기만).
 * 여행상품과 이어지지 않은 예약은 일정을 알 수 없어 빠진다(unlinked 로 건수만 알려 준다).
 * 티오프 시간·메모·수배 상태는 담당자가 적는 값이라 따로 저장한다(라운딩은 컬렉션 `round-notes`, 숙박은 `stay-notes` — id 는 그 줄의 id).
 */
export type TripLite = Pick<Trip, "key" | "code" | "href" | "customerName" | "people" | "productName" | "departDate" | "returnDate" | "status" | "requestNote">;
export interface RoundRow { id: string; date: string; courseId: string; courseName: string; holes: number; style: string; trip: TripLite }
export interface StayRow { id: string; checkIn: string; checkOut: string; nights: number; hotelName: string; trip: TripLite }

const lite = (t: Trip): TripLite => ({ key: t.key, code: t.code, href: t.href, customerName: t.customerName, people: t.people, productName: t.productName, departDate: t.departDate, returnDate: t.returnDate, status: t.status, requestNote: t.requestNote });
const nextDay = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export async function arrangementsOf(trips: Trip[]): Promise<{ rounds: RoundRow[]; stays: StayRow[]; unlinked: number }> {
  const cache = new Map<string, Promise<{ product: Product; ctx: QuoteContext } | null>>();
  const load = (id: string) => {
    if (!cache.has(id)) cache.set(id, (async () => { const product = await products().get(id); return product ? { product, ctx: await buildContext(product) } : null; })().catch((e) => { console.error("[rounds] 여행상품을 읽지 못했습니다", id, e); return null; }));
    return cache.get(id)!;
  };
  const rounds: RoundRow[] = [], stays: StayRow[] = [];
  let unlinked = 0;
  for (const t of trips) {
    if (t.status === "cancelled" || !t.departDate) continue;
    const hit = t.productId ? await load(t.productId) : null;
    if (!hit) { unlinked++; continue; }
    const row = computeRow(hit.product, hit.ctx, t.departDate);
    const seen = new Map<string, number>();
    for (const r of row.breakdown.golfRounds) {
      if (!r.holes) continue;
      const base = `${t.key}|${r.date}|${r.courseId}`, k = seen.get(base) ?? 0;
      seen.set(base, k + 1);
      rounds.push({ id: k ? `${base}|${k}` : base, date: r.date, courseId: r.courseId, courseName: r.courseName, holes: r.holes, style: r.style ?? "", trip: lite(t) });
    }
    const nights = row.breakdown.hotelNights;
    for (let i = 0; i < nights.length; ) {
      let j = i;
      while (j + 1 < nights.length && nights[j + 1].hotelId === nights[i].hotelId) j++;
      stays.push({ id: `${t.key}|${nights[i].date}|${nights[i].hotelId}`, checkIn: nights[i].date, checkOut: nextDay(nights[j].date), nights: j - i + 1, hotelName: nights[i].hotelName, trip: lite(t) });
      i = j + 1;
    }
  }
  rounds.sort((a, b) => a.date.localeCompare(b.date) || a.courseName.localeCompare(b.courseName, "ko") || a.trip.code.localeCompare(b.trip.code));
  stays.sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.hotelName.localeCompare(b.hotelName, "ko") || a.trip.code.localeCompare(b.trip.code));
  return { rounds, stays, unlinked };
}

const notes = () => collection<RoundNote>("round-notes");
const stayNotes = () => collection<StayNote>("stay-notes");
export const listRoundNotes = () => notes().list();
export const listStayNotes = () => stayNotes().list();

export interface NotePatch { teeOff?: string; memo?: string; arrangeStatus?: ArrangeStatus }
/**
 * 라운딩 · 숙박 한 줄의 기록 저장(보낸 칸만 바꾼다).
 * - 티오프·메모가 비고 수배 상태가 미수배일 때만 기록을 지운다. 수배 상태를 적기 전에 저장된 기록은 미수배로 읽는다.
 * - 수배 상태가 바뀌면 바꾼 날(today, 한국시간)을 함께 적는다. 누가 바꿨는지는 적지 않는다 — `updatedBy` 는 티오프·메모를 고친 저장에만 남긴다.
 * - 바뀐 칸이 없으면 다시 쓰지 않는다.
 */
async function saveNote(col: Collection<RoundNote>, id: string, patch: NotePatch, user: string, today: string): Promise<RoundNote | null> {
  const cur = await col.get(id);
  const teeOff = patch.teeOff ?? cur?.teeOff ?? "", memo = (patch.memo ?? cur?.memo ?? "").trim();
  const was = arrangeOf(cur), status = patch.arrangeStatus ?? was;
  if (!teeOff && !memo && status === "none") { if (cur) await col.remove(id); return null; }
  const textChanged = teeOff !== (cur?.teeOff ?? "") || memo !== (cur?.memo ?? "");
  if (cur && !textChanged && status === was) return cur;
  const arrangeDate = status === was ? (cur?.arrangeDate ?? "") : today;
  const by = textChanged ? user : (cur?.updatedBy ?? "");
  return col.upsert({ id, ...(teeOff ? { teeOff } : {}), ...(memo ? { memo } : {}), ...(status !== "none" ? { arrangeStatus: status, ...(arrangeDate ? { arrangeDate } : {}) } : {}), ...(by ? { updatedBy: by } : {}), updatedAt: nowIso() });
}
/** 라운딩 한 건의 티오프·메모·수배 상태 */
export const saveRoundNote = (id: string, patch: NotePatch, user: string, today: string): Promise<RoundNote | null> => saveNote(notes(), id, patch, user, today);
/** 숙박 한 건의 메모·수배 상태(티오프는 없다) */
export const saveStayNote = (id: string, patch: Omit<NotePatch, "teeOff">, user: string, today: string): Promise<StayNote | null> => saveNote(stayNotes(), id, { memo: patch.memo, arrangeStatus: patch.arrangeStatus }, user, today);
