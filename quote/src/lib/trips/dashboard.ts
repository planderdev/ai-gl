import type { Trip } from "./service";

/**
 * 대시보드(종합 예약 현황)용 집계 — 순수 함수. 행사(Trip) 목록을 읽기만 하고 금액을 새로 계산하지 않는다.
 * 취소 건은 모든 집계에서 뺀다.
 */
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
