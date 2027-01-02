import { PROVIDERS } from "@/lib/crawler/providers";
import { products } from "@/lib/products/service";
import { collection, nowIso } from "@/lib/store/collection";
import { fares } from "./service";
import { buildFlights, FLIGHT_RE, TIME_RE, type FlightInfo, type FlightNote } from "./flights";

export const flightNotes = () => collection<FlightNote>("flight-notes");
const crawlRoutes = () => PROVIDERS.flatMap((p) => p.routes.map((r) => ({ ...r, label: p.label })));

/** 항공편 목록 — 수집 노선 · 운임 · 여행상품 + 담당자가 적은 시각(`flight-notes`)에서 만든다 */
export async function listFlights(): Promise<FlightInfo[]> {
  const [fs, ps, ns] = await Promise.all([fares().list(), products().list(), flightNotes().list()]);
  return buildFlights(fs, ps, crawlRoutes(), ns);
}

export class FlightInputError extends Error {}
const code = (v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : "");
/** 편의 시각을 적는다. 목록에 없는 편이면 구간(출발 · 도착 공항)이 있어야 새 편으로 더한다. 시각을 둘 다 비우면 적은 값을 지운다 */
export async function saveFlightNote(input: { flightNo?: unknown; dep?: unknown; arr?: unknown; origin?: unknown; destination?: unknown; pair?: unknown }): Promise<{ removed: boolean }> {
  const id = code(input.flightNo);
  if (!FLIGHT_RE.test(id)) throw new FlightInputError("편명은 항공사 코드 2자 + 숫자로 적습니다(예: LJ385).");
  const dep = typeof input.dep === "string" ? input.dep.trim() : "", arr = typeof input.arr === "string" ? input.arr.trim() : "";
  if ((dep && !TIME_RE.test(dep)) || (arr && !TIME_RE.test(arr))) throw new FlightInputError("시각은 HH:MM 으로 적습니다(예: 16:05).");
  if (!!dep !== !!arr) throw new FlightInputError("출발 시각과 도착 시각을 함께 적습니다.");
  const origin = code(input.origin), destination = code(input.destination), pair = code(input.pair);
  for (const a of [origin, destination]) if (a && !/^[A-Z]{3}$/.test(a)) throw new FlightInputError("공항은 영문 3자로 적습니다(예: ICN).");
  if (pair && !FLIGHT_RE.test(pair)) throw new FlightInputError("짝편은 편명으로 적습니다(예: LJ386).");
  const [fs, ps, cur] = await Promise.all([fares().list(), products().list(), flightNotes().get(id)]);
  const known = buildFlights(fs, ps, crawlRoutes()).some((x) => x.flightNo === id);
  if (!dep && !(origin && destination && !known)) { if (cur) await flightNotes().remove(id); return { removed: true }; }
  if (!known && !(origin && destination) && !(cur?.origin && cur?.destination)) throw new FlightInputError("목록에 없는 편은 출발 · 도착 공항을 함께 적습니다.");
  await flightNotes().upsert({ id, dep, arr, origin: origin || cur?.origin, destination: destination || cur?.destination, pair: pair || cur?.pair, updatedAt: nowIso() });
  return { removed: false };
}
export async function removeFlightNote(flightNo: string) { const id = code(flightNo); if (await flightNotes().get(id)) await flightNotes().remove(id); }
