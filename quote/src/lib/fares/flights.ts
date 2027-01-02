/**
 * 항공편 목록(항공 원가표의 ‘항공사 · 항공편’) — 2027-01-02 사용자 지시 “항공사 코드도 원가표 형태로 크롤링 · 상품 등록 때는 선택”.
 * 저장하지 않는다: 크롤러가 수집하는 노선 + 수집 · 입력된 운임 + 항공 포함 여행상품에 적힌 편에서 볼 때마다 만든다(순수 함수 — 화면에서도 쓴다).
 */
import type { FlightFare, Product } from "@/types";
import { airlineName } from "@/lib/format";

export interface FlightInfo {
  airline: string; // RS
  airlineName: string;
  flightNo: string; // RS741
  origin: string;
  destination: string;
  dep: string; // HH:MM — 모르면 ""
  arr: string;
  /** 왕복으로 함께 쓰는 편(수집 노선 · 여행상품에서 읽은 짝) */
  pair: string;
  /** 크롤러가 수집하는 편이면 그 항공사 이름 */
  crawl: string;
  fareDays: number; // 운임이 들어 있는 날 수
  okDays: number; // 그 가운데 금액이 확인된 날 수
  lastCaptured: string; // 마지막 수집 · 입력 시각(없으면 "")
  products: number; // 이 편을 쓰는 여행상품 수
  /** 시각을 담당자가 직접 적었는가(적은 값이 수집 · 여행상품의 값보다 앞선다) */
  timeByHand: boolean;
  /** 직접 더한 편(수집 노선 · 운임 · 여행상품 어디에도 없다) — 지울 수 있다 */
  handOnly: boolean;
}
/** 담당자가 항공편 목록에 직접 적은 값(`flight-notes`, id = 편명) — 시각, 그리고 목록에 없는 편을 더할 때의 구간 · 짝편 */
export interface FlightNote { id: string; dep: string; arr: string; origin?: string; destination?: string; pair?: string; updatedAt: string }
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const FLIGHT_RE = /^[A-Z0-9]{2}\d{2,4}[A-Z]?$/;
export interface CrawlRoute { label: string; departure: string; arrival: string; outboundFlightNo: string; returnFlightNo: string }

export const airlineOf = (flightNo: string) => flightNo.toUpperCase().replace(/\d+[A-Z]?$/, "");
/** 수집 값의 시각 표기(“08:45” · “0845” · “2027-01-05T08:45:00”)를 HH:MM 으로 */
export function hhmm(v: unknown): string {
  if (typeof v !== "string") return "";
  const all = [...v.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (all.length) { const m = all[0]; return `${m[1].padStart(2, "0")}:${m[2]}`; }
  return /^\d{4}$/.test(v.trim()) ? `${v.trim().slice(0, 2)}:${v.trim().slice(2)}` : "";
}

export function buildFlights(fares: FlightFare[], products: Product[], routes: CrawlRoute[], notes: FlightNote[] = []): FlightInfo[] {
  const map = new Map<string, FlightInfo>();
  const get = (flightNo: string, origin = "", destination = "") => {
    const no = flightNo.trim().toUpperCase();
    let x = map.get(no);
    if (!x) { const a = airlineOf(no); x = { airline: a, airlineName: airlineName(a), flightNo: no, origin: "", destination: "", dep: "", arr: "", pair: "", crawl: "", fareDays: 0, okDays: 0, lastCaptured: "", products: 0, timeByHand: false, handOnly: false }; map.set(no, x); }
    if (!x.origin && origin) x.origin = origin.toUpperCase();
    if (!x.destination && destination) x.destination = destination.toUpperCase();
    return x;
  };
  for (const r of routes) {
    const out = get(r.outboundFlightNo, r.departure, r.arrival), back = get(r.returnFlightNo, r.arrival, r.departure);
    out.crawl = back.crawl = r.label;
    out.pair ||= back.flightNo; back.pair ||= out.flightNo;
  }
  const timeAt = new Map<string, string>();
  for (const f of fares) {
    if (!f.flightNo) continue;
    const x = get(f.flightNo, f.origin, f.destination);
    x.fareDays++; if (f.status === "ok") x.okDays++;
    if (f.capturedAt > x.lastCaptured) x.lastCaptured = f.capturedAt;
    const dep = hhmm(f.meta?.dep), arr = hhmm(f.meta?.arr);
    if (dep && arr && f.capturedAt >= (timeAt.get(x.flightNo) ?? "")) { x.dep = dep; x.arr = arr; timeAt.set(x.flightNo, f.capturedAt); }
  }
  for (const p of products) {
    if (p.saleType === "land" || !p.outbound?.flightNo || !p.inbound?.flightNo) continue;
    const out = get(p.outbound.flightNo, p.outbound.origin, p.outbound.destination), back = get(p.inbound.flightNo, p.inbound.origin, p.inbound.destination);
    out.products++; back.products++;
    if (!out.dep && p.outbound.dep) { out.dep = p.outbound.dep; out.arr = p.outbound.arr; }
    if (!back.dep && p.inbound.dep) { back.dep = p.inbound.dep; back.arr = p.inbound.arr; }
    out.pair ||= back.flightNo; back.pair ||= out.flightNo;
  }
  // 직접 적은 값: 시각은 다른 출처보다 앞서고, 구간 · 짝편은 모르는 자리만 채운다
  for (const n of notes) {
    const known = map.has(n.id.trim().toUpperCase());
    const x = get(n.id, n.origin, n.destination);
    if (!known) x.handOnly = true;
    if (n.dep && n.arr) { x.dep = n.dep; x.arr = n.arr; x.timeByHand = true; }
    if (n.pair && !x.pair) x.pair = n.pair.toUpperCase();
  }
  for (const x of map.values()) { const b = x.pair ? map.get(x.pair) : undefined; if (b && !b.pair) b.pair = x.flightNo; }
  return [...map.values()].filter((x) => x.airline && x.airline !== x.flightNo).sort((a, b) => a.airline.localeCompare(b.airline) || a.flightNo.localeCompare(b.flightNo, "en", { numeric: true }));
}

/** 고를 수 있는 항공사 코드(항공편 목록에 있는 것) */
export const airlinesOf = (flights: FlightInfo[]) => [...new Map(flights.map((f) => [f.airline, f.airlineName])).entries()].map(([code, name]) => ({ code, name }));
export const flightLabel = (f: FlightInfo) => `${f.flightNo}${f.origin && f.destination ? ` ${f.origin}→${f.destination}` : ""}${f.dep ? ` ${f.dep}` : ""}`;
