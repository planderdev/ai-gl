import type { Product, QuoteContext, RoundNote } from "@/types";
import { computeRow } from "@/lib/pricing/engine";
import { buildContext, products } from "@/lib/products/service";
import { collection, nowIso } from "@/lib/store/collection";
import type { Trip } from "./service";

/**
 * 라운딩·숙박 현황 — 예약의 출발일을 원가표 일정에 대입해 날짜별 골프장·호텔을 뽑는다(읽기만).
 * 원가표와 이어지지 않은 예약은 일정을 알 수 없어 빠진다(unlinked 로 건수만 알려 준다).
 * 티오프 시간·메모는 담당자가 적는 값이라 따로 저장한다(컬렉션 `round-notes`).
 */
export type TripLite = Pick<Trip, "key" | "code" | "href" | "customerName" | "people" | "productName" | "departDate" | "returnDate" | "status" | "requestNote">;
export interface RoundRow { id: string; date: string; courseId: string; courseName: string; holes: number; style: string; trip: TripLite }
export interface StayRow { id: string; checkIn: string; checkOut: string; nights: number; hotelName: string; trip: TripLite }

const lite = (t: Trip): TripLite => ({ key: t.key, code: t.code, href: t.href, customerName: t.customerName, people: t.people, productName: t.productName, departDate: t.departDate, returnDate: t.returnDate, status: t.status, requestNote: t.requestNote });
const nextDay = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export async function arrangementsOf(trips: Trip[]): Promise<{ rounds: RoundRow[]; stays: StayRow[]; unlinked: number }> {
  const cache = new Map<string, Promise<{ product: Product; ctx: QuoteContext } | null>>();
  const load = (id: string) => {
    if (!cache.has(id)) cache.set(id, (async () => { const product = await products().get(id); return product ? { product, ctx: await buildContext(product) } : null; })().catch((e) => { console.error("[rounds] 원가표를 읽지 못했습니다", id, e); return null; }));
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
export const listRoundNotes = () => notes().list();
/** 티오프·메모 저장. 둘 다 비우면 기록을 지운다 */
export async function saveRoundNote(id: string, patch: { teeOff?: string; memo?: string }, user: string): Promise<RoundNote | null> {
  const cur = await notes().get(id);
  const teeOff = patch.teeOff ?? cur?.teeOff ?? "", memo = (patch.memo ?? cur?.memo ?? "").trim();
  if (!teeOff && !memo) { if (cur) await notes().remove(id); return null; }
  return notes().upsert({ id, ...(teeOff ? { teeOff } : {}), ...(memo ? { memo } : {}), ...(user ? { updatedBy: user } : {}), updatedAt: nowIso() });
}
