import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { isFileName } from "@/lib/store/files";
import { loadConfig } from "./catalog";
import { addDaysIso, todayKstIso } from "./config";

/**
 * 포스터 상품: 일정표 · 요금표 없이 **이미지 한 장**으로 고객 사이트에 올리는 상품(사이트관리 › 포스터 상품, `cms-sgl-posters`).
 * 고객 화면에는 상태가 ‘공개’이고 이미지가 있는 것만, 여기서 만든 `PublicPoster` 로만 넘긴다(관리자 메모 같은 칸을 더해도 고객 화면으로 새지 않게).
 * 기본은 상담 문의만 받는다. ‘예약 받기’를 켜고 1인 요금과 출발일을 적은 포스터는 예약까지 받는다(2026-12-08 사용자 결정).
 * 여행상품과 이어지지 않으므로 금액은 포스터에 적은 1인 요금 × 인원이고, 예약할 때 서버가 이 기록에서 다시 계산한다(`createBooking`).
 */
export interface PosterBooking { price: number; nights: number; departures: string[] }
export interface PublicPoster { id: string; title: string; region: string; period: string; summary: string; imageName: string; image: string; alt: string; /** 예약을 받는 포스터면 조건, 상담 문의만 받으면 null */ booking: PosterBooking | null }
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true" || v === "on";
export const posterImageSrc = (name: string) => `/api/public/sgl/poster-image/${name}`;
export const posterHref = (id: string) => `/sgl/poster/${encodeURIComponent(id)}`;
export const POSTER_PRICE_MAX = 100_000_000;
export const POSTER_NIGHTS_MAX = 30;
export const POSTER_DEPARTURE_MAX = 60;

/** 출발일 칸(한 줄에 하나, `2027-02-14` · `2027.2.14` · `2027/02/14`) → 실제로 있는 날짜만, 겹치지 않게, 이른 날부터. 날짜 뒤의 글(요일 · 메모)은 버린다 */
export function parseDepartures(v: unknown): string[] {
  const lines = Array.isArray(v) ? v.map((x) => String(x ?? "")) : typeof v === "string" ? v.split(/[\n,]/) : [];
  const out = new Set<string>();
  for (const line of lines) {
    const m = /^\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/.exec(line);
    if (!m) continue;
    const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    const d = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso) out.add(iso);
  }
  return [...out].sort();
}
/**
 * 저장된 포스터 한 건 → 예약 조건(순수 함수). ‘예약 받기’가 꺼져 있거나, 1인 요금이 없거나, firstDay(오늘 + 온라인 예약 마감 일수) 이후의 출발일이 없으면 null — 그 포스터는 상담 문의만 받는다.
 * 금액 · 출발일을 지어내지 않는다(적은 값만 쓴다).
 */
export function posterBookingOf(x: Record<string, unknown>, firstDay: string): PosterBooking | null {
  if (!on(x.booking_on)) return null;
  const price = Math.round(Number(x.price));
  if (!Number.isFinite(price) || price <= 0 || price > POSTER_PRICE_MAX) return null;
  const departures = parseDepartures(x.departures).filter((d) => d >= firstDay).slice(0, POSTER_DEPARTURE_MAX);
  if (!departures.length) return null;
  const nights = Math.round(Number(x.nights));
  return { price, nights: Number.isFinite(nights) && nights > 0 && nights <= POSTER_NIGHTS_MAX ? nights : 0, departures };
}

export async function listPosters(): Promise<PublicPoster[]> {
  const c = collectionById("sgl-posters");
  if (!c) return [];
  const [items, config] = await Promise.all([listItems(c), loadConfig()]);
  const firstDay = addDaysIso(todayKstIso(), config.leadDays);
  return items.filter((x) => x.status === "publish" && isFileName(x.image) && s(x.title)).map((x) => {
    const imageName = x.image as string, title = s(x.title);
    return { id: String(x.id), title, region: s(x.region), period: s(x.period), summary: s(x.summary), imageName, image: posterImageSrc(imageName), alt: s(x.image_alt) || `${title} 포스터`, booking: posterBookingOf(x, firstDay) };
  });
}
export const findPoster = async (id: string) => (await listPosters()).find((p) => p.id === id) ?? null;
